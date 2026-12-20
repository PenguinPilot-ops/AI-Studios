import fs from 'node:fs'
import {fileURLToPath} from 'node:url'
export const dir = process.env.STUDIO_DATA || fileURLToPath(new URL('./data/', import.meta.url))
import {join} from 'node:path'
export const log=join(dir,'events.jsonl')
export const ids=['codex','herbert','dot']
const states=['working','waiting','thinking','idle','done','stopped','failed']
function check(ok){if(!ok) throw Error('Ungültiges Ereignis. Siehe Liesmich.md.')}
function label(s,n=84){
  check(typeof s==='string' && s.trim() && s.length<=n && !/[\u0000-\u001f\u007f<>]|https?:|@|sk-|bearer |password|passwort|api.?key|\\|[a-zA-Z0-9_=-]{32}/i.test(s))
  return s.trim()
}
function agent(id){
  check(typeof id==='string' && /^[a-z][a-z0-9-]{0,22}$/.test(id) && id!=='post')
  return id
}
export function record(input,source='local'){
  const {type,id,task,state,note,from,to,result,summary,name,room}=input
  let e={type,source,at:new Date().toISOString()}
  if(type==='prompt'){
    check(id==='codex' || id==='herbert')
    Object.assign(e,{id,task:label(task,64),note:label(note,900)})
  }else if(type==='card'){Object.assign(e,{id:agent(id),task:label(task),note:label(note,144)})}else if(type==='mail'){
    check(['sent','received','unconfirmed'].includes(result) && from!==to)
    Object.assign(e,{from:agent(from),to:agent(to),summary:label(summary,144),result})
  }else if(type==='register'){
    check(!ids.includes(id))
    Object.assign(e,{id:agent(id),name:label(name,18),room:label(room,22)})
  }else{
    check(['start','status','end','snapshot'].includes(type) && states.includes(state))
    check(type==='snapshot'||(type==='end')===['done','stopped','failed'].includes(state))
    Object.assign(e,{id:agent(id),task:label(task),state})
    if(input.parent) e.parent=agent(input.parent); if(note) e.note=label(note,144)
    if(input.run && /^[a-f0-9]{16}$/.test(input.run)) e.run=input.run
  }
  fs.mkdirSync(dir,{recursive:true})
  fs.appendFileSync(log,JSON.stringify(e)+'\n',{mode:0o600})
  return e
}
export function read(){
  if(!fs.existsSync(log))return []
  const data=fs.readFileSync(log,'utf8').split(/\r?\n/).filter(Boolean)
  return data.map(line=>JSON.parse(line))
}

