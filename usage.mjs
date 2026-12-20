// Read only structured usage metadata from the linked local Codex rollout.
// No transcript fields, filenames, account details or raw IDs leave this module.
import {open,realpath} from 'node:fs/promises'
import {join,basename,relative,isAbsolute,sep} from 'node:path'
import {homedir} from 'node:os'

const fields=['total_tokens','input_tokens','output_tokens','cached_input_tokens']
const number=n=>Number.isSafeInteger(n)&&n>=0
const chunkSize=512*1024,maxRecord=32768
const header=/^\{"timestamp":"[^"]{1,40}",(?:"ordinal":\d+,)?"type":"event_msg","payload":\{"type":"(task_started|task_complete|turn_aborted|token_count)"/
function metadata(line){
  if(line.length>maxRecord||line[0]!==123)return
  const match=header.exec(line.subarray(0,160).toString())
  if(!match)return
  try{
    const {timestamp,payload:p}=JSON.parse(line.toString())
    const at=Date.parse(timestamp)
    if(!number(at)||p.type!==match[1])return
    if(p.type!=='token_count')return {at,type:p.type}
    const counts=fields.map(k=>p.info?.total_token_usage?.[k])
    if(!counts.every(number)||counts[3]>counts[1])return
    return {at,counts,limits:limits(p.rate_limits)}
  }catch{}
}
export function limits(raw){
  if((raw?.limit_id??raw?.limitId)!=='codex')return []
  const result=[]
  for(const w of [raw.primary,raw.secondary]){
    if(!w)continue
    const used=w.used_percent??w.usedPercent,minutes=w.window_minutes??w.windowDurationMins
    const reset=(w.resets_at??w.resetsAt)*1000
    if(Number.isFinite(used)&&used>=0&&used<=100&&number(reset)&&reset>0&&number(minutes)&&minutes>0)
      result.push({used,minutes,reset})
  }
  return result
}
function reduce(state,item){
  if(!item)return
  const {at,type,counts}=item
  if(type==='task_started'){
    if(state.start===at)return
    state.start=at
    state.base=state.last
    state.end=state.sample=null
  }else if(type){
    if(at>=state.start)state.end=at
  }else{
    if(item.limits.length&&(!state.limitAt||at>=state.limitAt)){
      state.limitAt=at;state.limits=item.limits
    }
    if(state.last&&counts.some((n,i)=>n<state.last[i]))return
    if(state.last&&counts[0]===state.last[0])return
    state.last=counts
    if(at>=state.start&&state.base&&!state.end){
      const [total,input,output,cached]=counts.map((n,i)=>n-state.base[i])
      if(cached<=input)state.sample={total,input,output,cached,at}
    }
  }
}
// Ignore an unfinished trailing record until its newline arrives. Scan backwards
// once for the current turn's baseline, then process only appended bytes.
async function scan(file,state,size){
  const cold=state.offset===undefined
  let end=size,carry=Buffer.alloc(0),offset,found=false
  const floor=cold?Math.max(0,size-64*1024*1024):state.offset
  const rows=[]
  outer:while(end>floor){
    const from=Math.max(floor,end-chunkSize)
    const bytes=Buffer.allocUnsafe(end-from)
    const read=await file.read(bytes,0,bytes.length,from)
    if(read.bytesRead!==bytes.length)throw Error('short read')
    const buf=carry.length?Buffer.concat([bytes,carry]):bytes
    let pos=buf.length
    if(offset===undefined){
      pos=buf.lastIndexOf(10)
      if(pos===-1){end=from;continue}
      offset=from+pos+1
    }
    while(pos>0){
      const i=buf.lastIndexOf(10,pos-1)
      if(i<0&&from>floor)break
      if(i<0&&cold&&floor>0)break
      const row=metadata(buf.subarray(i+1,pos))
      if(row){
        rows.push(row)
        if(cold&&found&&row.counts)break outer
        if(row.type==='task_started')found=true
      }
      pos=i
    }
    carry=pos>0?Buffer.from(buf.subarray(0,Math.min(pos,maxRecord+1))):Buffer.alloc(0)
    end=from
  }
  if(offset===undefined)return
  // Only a completely observed first turn can have a zero baseline.
  if(cold&&floor===0&&rows.filter(r=>r.type==='task_started').length===1&&!rows.at(-1)?.counts)
    state.last=[0,0,0,0]
  for(const row of rows.reverse())reduce(state,row)
  state.offset=offset
}
export function createUsage(home=process.env.CODEX_HOME||join(homedir(),'.codex')){
  let state={},pending,source,refreshAt=0
  async function update(path,id,getLimits){
    if(!path||!id||!isAbsolute(path)||!/^[a-f0-9-]{36}$/i.test(id))throw Error('source')
    const [root,target]=await Promise.all([realpath(join(home,'sessions')),realpath(path)])
    const rel=relative(root,target)
    if(rel.split(sep)[0]==='..'||isAbsolute(rel)||!basename(target).startsWith('rollout-')||!basename(target).endsWith('-'+id+'.jsonl'))throw Error('scope')
    const file=await open(target,'r')
    try{
      const {size,ino,birthtimeMs}=await file.stat()
      const key=[target,ino,birthtimeMs].join('/')
      if(source!==key||size<state.offset){state={};source=key;refreshAt=0}
      if(size!==state.offset)await scan(file,state,size)
    }finally{await file.close()}
    const now=Date.now()
    if(getLimits&&now>refreshAt&&(!state.limitAt||now-state.limitAt>90000)){
      refreshAt=now+90000
      const current=state
      getLimits().then(data=>{
        const windows=limits(data?.rateLimitsByLimitId?.codex||data?.rateLimits)
        if(windows.length&&(!current.limitAt||current.limitAt<now)){
          current.limits=windows;current.limitAt=now
        }
      }).catch(()=>{})
    }
    const {start,end,sample,limits:windows,limitAt}=state
    return {start,end,sample,windows,limitAt}
  }
  return (path,id,getLimits)=>pending??=update(path,id,getLimits).finally(()=>{pending=null})
}
