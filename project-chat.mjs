// AI Studios 1.0. Narrow project-only bridge. The browser never supplies CLI
// options, a system path, an RPC method, a thread ID or a pagination cursor.
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {dir} from './events.mjs'
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {randomUUID} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {binding,executable,hash,sameRoot} from './codex-quelle.mjs'
import {cliEnv,prepare} from './chat.mjs'
import {requireValid as check} from './storage.mjs'

const project=fileURLToPath(new URL('.',import.meta.url))
const offline='Projektchat nicht erreichbar. Bitte Verbindung prüfen.'
const flags=['--no-daemon','--sandbox','read-only','--ask-for-approval','never',
  '-c','web_search="disabled"','-c','mcp_servers={}',
  ...['shell_tool','unified_exec','shell_snapshot','apps','plugins','hooks','computer_use',
     'browser_use','image_generation','memories','multi_agent_v2'].flatMap(f=>['--disable',f]),
  'app-server','--stdio']

function open(root) {
  const proc=spawn(executable(root),flags,{cwd:root,env:cliEnv(),windowsHide:true,stdio:['pipe','pipe','ignore']})
  const calls=new Map()
  let closed=false, seq=0
  function write(value){if(!closed)proc.stdin.write(JSON.stringify(value)+'\n')}
  function close(){
    if(closed)return
    closed=true
    for(const entry of calls.values()){clearTimeout(entry.timeout);entry.reject(Error())}
    calls.clear()
    proc.stdin.end()
    setTimeout(()=>{if(proc.exitCode===null)proc.kill()},900).unref()
    rpc.lost?.()
  }
  function call(method,params){
    return new Promise((resolve,reject)=>{
      if(closed)return reject(Error())
      const id=++seq
      calls.set(id,{resolve,reject,timeout:setTimeout(close,18000)})
      write({id,method,params})
    })
  }
  const rpc={call,close,async init(){
    await call('initialize',{clientInfo:{name:'ai_studios_chat',title:'AI Studios',version:'1.0'},capabilities:{experimentalApi:true}})
    write({method:'initialized'})
  }}
  for(const s of [proc,proc.stdin,proc.stdout])s.on('error',close)
  proc.on('exit',close)
  createInterface({input:proc.stdout}).on('line',line=>{
    if(closed)return
    try{
      const {id,result,method,params}=JSON.parse(line)
      if(method){
        if(id!=null)return write({id,error:{code:-32601,message:'Unavailable'}})
        rpc.receive?.(method,params)
        return
      }
      const c=calls.get(id)
      if(!c)return
      calls.delete(id);clearTimeout(c.timeout)
      if(result)c.resolve(result)
      else c.reject(Error())
    }catch{close()}
  })
  return rpc
}

const isReply=item=>item?.type==='agentMessage'&&[null,undefined,'final_answer','partial_answer'].includes(item.phase)
const visible=s=>typeof s==='string'&&!/^\s*(?:# AGENTS\.md instructions|<(?:environment_context|codex_delegation|permissions|system|developer|instructions|app-context|skills_instructions|subagent_notification|codex_app|skills|collaboration_mode|turn_aborted|system-reminder|local-context|user_instructions|agents_md|sandbox_context|app_context)\b)/i.test(s)
function messages(turns){
  const out=[]
  for(const turn of turns.slice().reverse()){
    for(const item of turn.items||[]){
      const user=item.type==='userMessage'
      if(!user&&!isReply(item))continue
      const value=user?(item.content||[]).filter(c=>c.type==='text'&&visible(c.text)).map(c=>c.text).join('\n'):item.text
      if(visible(value)&&value.trim())out.push({user,text:value.length>32000?value.slice(0,32000)+' …':value})
    }
  }
  return out
}
async function projectRows(rpc){
  const {data}=await rpc.call('thread/list',{cwd:project,currentAccountOnly:true,useStateDbOnly:true,limit:60,archived:false,sortKey:'updated_at'})
  const rows=data.filter(t=>typeof t.id==='string'&&!t.parentThreadId&&!t.attachedToThreadId&&!t.ephemeral&&sameRoot(t.cwd,project))
  return rows
}
export async function setupChats(start=open){
  const rpc=start(project)
  try {
    await rpc.init()
    return (await projectRows(rpc)).map(t=>info(t,null))
  } finally {rpc.close()}
}
function info(t,main){
  const key=hash(t.id)
  return {key,main:key===main,name:t.name?.trim().slice(0,100)||(key===main?'AI Studios · Hauptchat':'Projektchat · '+key.slice(-5)),
    model:typeof t.model==='string'?t.model.slice(0,64):null,updated:t.updatedAt}
}
const query=(threadId,itemsView,cursor)=>({threadId,itemsView,deferImages:true,sortDirection:'desc',limit:itemsView==='notLoaded'?1:5,cursor})
const stamp=t=>t?hash([t.id,t.status,t.completedAt].join('/')):'empty'

// The Desktop saves follow-ups and progress messages as individual items.
// The turn summary alone omits both. Keep cursors, IDs and raw outputs server-side.
const itemParams=(threadId,turnId)=>({threadId,turnId,limit:80,deferImages:true,
  deferOutput:{commandExecution:true,mcpToolCall:true}})
function publicItem(row){
  const i=row.item
  if(!i||!['userMessage','agentMessage'].includes(i.type))return []
  const progress=i.type==='agentMessage'&&i.phase==='commentary'
  if(!progress&&i.type==='agentMessage'&&!isReply(i))return []
  const msg=messages([{items:[progress?{...i,phase:'partial_answer'}:i]}])[0]
  if(!msg)return []
  return [{...msg,progress,id:hash(row.turnId+'/'+i.id),at:row.startedAtMs||row.completedAtMs||null}]
}
async function recent(rpc,id,page,ref,older){
  // Fetch only the requested project's turns, newest first. Prior turns can
  // be paged without ever putting a raw continuation token in the browser.
  let cursor=older?ref.before:undefined,items=[],pages=0,anchor
  const turns=page.data
  for(let i=0;i<turns.length;i++){
    const turn=turns[i]
    if(cursor&&cursor.turn!==turn.id)continue
    do{
      const data=await rpc.call('thread/items/list',{...itemParams(id,turn.id),sortDirection:'desc',cursor:cursor?.cursor})
      if(!older&&!anchor&&i===0)anchor=data.data[0]?.item?.id
      items.push(...data.data.flatMap(publicItem))
      cursor=data.nextCursor?{turn:turn.id,cursor:data.nextCursor}:null
      pages++
      if(pages>=6||items.length>=14){
        if(!cursor&&turns[i+1])cursor={turn:turns[i+1].id}
        break
      }
    }while(cursor)
    if(pages>=6||items.length>=14)break
  }
  if(!older)ref.anchor=anchor
  ref.before=cursor
  ref.cursor=page.nextCursor
  ref.page=cursor?turns.map(t=>({id:t.id})):null
  return items.reverse()
}
async function newItems(rpc,id,turnId,ref){
  if(!ref.anchor)return {changed:true}
  const out=[]
  let cursor={type:'item',itemId:ref.anchor},last=ref.anchor
  for(let i=0;i<4;i++){
    const data=await rpc.call('thread/items/list',{...itemParams(id,turnId),sortDirection:'asc',cursor})
    out.push(...data.data.flatMap(publicItem))
    last=data.data.at(-1)?.item?.id||last
    if(!data.nextCursor){
      // A lost response must not advance the browser's last visible position.
      if(out.length)ref.next={anchor:last,ack:randomUUID()}
      else ref.anchor=last
      return {added:out,ack:out.length?ref.next.ack:undefined}
    }
    cursor=data.nextCursor
  }
  return {changed:true}
}
function partsFor(input){
  const {picture}=prepare(input)
  const parts=[{type:'text',text:input.message.trim(),text_elements:[]}]
  if(input.card)parts.push({type:'text',text:'\n\nAngehängte Karte als Referenz\n'+input.card,text_elements:[]})
  if(picture)parts.push({type:'image',url:'data:image/'+(picture.ext==='jpg'?'jpeg':picture.ext)+';base64,'+input.image})
  return parts
}

async function stream(rpc,res,threadId,input){
  const parts=partsFor(input)
  const restored=await rpc.call('thread/resume',{threadId,excludeTurns:true,sandbox:'read-only',approvalPolicy:'never',useSearchMcp:false})
  check(restored.thread?.id===threadId&&sameRoot(restored.thread.cwd,project)&&restored.sandbox?.type==='readOnly'&&
    restored.thread.canAcceptDirectInput!==false&&restored.thread.status?.type!=='active',409,'Chat derzeit nicht zum Schreiben bereit.')
  if(res.destroyed)return
  let turnId,resolve,done=false,timer,answer='',early=[],complete=false
  const ended=new Promise(r=>resolve=r)
  const deliver=obj=>{if(!res.destroyed&&!res.writableEnded)res.write(JSON.stringify(obj)+'\n')}
  const abort=()=>resolve(false)
  const items=new Map()
  function receive(method,p){
    if(done||p?.threadId!==threadId)return
    if(!turnId){
      if(early.length<1200&&['item/started','item/completed','item/agentMessage/delta','turn/completed'].includes(method))early.push([method,p])
      return
    }
    if((p.turnId??p.turn?.id)!==turnId)return
    if(method==='item/started'&&isReply(p.item))items.set(p.item.id,'')
    if(method==='item/agentMessage/delta'&&items.has(p.itemId)&&typeof p.delta==='string'){
      items.set(p.itemId,items.get(p.itemId)+p.delta)
      deliver({delta:p.delta})
    }
    if(method==='item/completed'&&isReply(p.item)&&visible(p.item.text)){
      items.set(p.item.id,p.item.text)
      answer=[...items.values()].join('\n\n')
      deliver({answer})
    }
    if(method==='turn/completed'){
      complete=true
      limited=p.turn.error?.codexErrorInfo==='usageLimitExceeded'||/usage limit|usage_limit_reached|quota exceeded/i.test(p.turn.error?.message||'')
      answer=messages([p.turn]).filter(m=>!m.user).map(m=>m.text).join('\n\n')||answer||[...items.values()].join('\n\n')
      resolve(p.turn.status==='completed'&&!!answer)
    }
  }
  let limited=false
  rpc.receive=receive;rpc.lost=abort
  res.once('close',abort)
  try{
    const started=await rpc.call('turn/start',{threadId,input:parts,approvalPolicy:'never',sandboxPolicy:{type:'readOnly',networkAccess:false}})
    turnId=started.turn?.id
    check(turnId,502,offline)
    res.writeHead(200,{'Content-Type':'application/x-ndjson; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'})
    deliver({started:true,model:restored.model})
    for(const [m,p] of early)receive(m,p)
    early=[]
    timer=setTimeout(abort,240000)
    if(await ended)deliver({done:true,answer})
    else deliver({error:limited?'Codex-Kontingent erreicht. Dein Entwurf bleibt erhalten.':'Antwort unterbrochen. Vor erneutem Senden den Verlauf prüfen.'})
  }finally{
    done=true;clearTimeout(timer);res.off('close',abort)
    if(turnId&&!complete)await rpc.call('turn/interrupt',{threadId,turnId}).catch(()=>{})
    if(res.headersSent&&!res.writableEnded)res.end()
  }
}

export function createProjectChat(start=open,resolveBinding=binding){
  const sessions=new Map(),busy=new Set(),pending=new Map()
  // One shared read-only process for snapshots. It never resumes a session,
  // runs a turn, submits input or opens a remote control port on its own.
  let opened=0,reader,idle
  async function getReader(){
    clearTimeout(idle)
    if(!reader){
      const rpc=start(project)
      const current=reader={rpc,ready:rpc.init()}
      rpc.lost=()=>{if(reader===current)reader=null}
    }
    const current=reader
    try{await current.ready;return current.rpc}
    catch(e){current.rpc.close();if(reader===current)reader=null;throw e}
  }
  function releaseReader(){
    clearTimeout(idle)
    idle=setTimeout(()=>{if(!opened){reader?.rpc.close();reader=null}else releaseReader()},45000).unref()
  }
  return async function projectChat(input,res){
    const {action,token}=input||{}
    check(['home','list','connect','disconnect','check','history','older','send','queue','cancelQueued'].includes(action))
    const record=sessions.get(token)
    if(action==='disconnect'){sessions.delete(token);return {disconnected:true}}
    const home=action==='home',connect=action==='connect'||home,list=action==='list',sending=action==='send',queue=action==='queue',cancel=action==='cancelQueued'
    const write=sending||queue||cancel
    for(const [key,value] of sessions)if(value.until<Date.now())sessions.delete(key)
    if(!list&&!connect)check(sessions.has(token),410,'Verbindung abgelaufen. Bitte den Projektchat neu auswählen.')
    if(connect&&!home)check(input.confirm===true&&typeof input.key==='string')
    if(sending||queue)check(input.send===true&&typeof input.stamp==='string')
    const bind=resolveBinding()
    if(home&&!bind?.key)return {auto:false}
    check(bind?.key&&sameRoot(bind.root,project),503,'Für AI Studios ist kein lokaler Projektchat verknüpft.')
    if(record)check(record.main===bind.key,410,'Projektzuordnung geändert. Bitte neu verbinden.')
    if(home){
      let config
      try{config=JSON.parse(readFileSync(join(dir,'projektchat.json'),'utf8'))}catch{}
      if(!config?.auto||config.key!==bind.key)return {auto:false}
    }
    const key=home?bind.key:connect?input.key:record?.key
    if(write)check(!busy.has(key),409,'In diesem Chat läuft bereits eine Antwort.')
    check(opened<4,429,'Bitte kurz warten.')
    if(write)busy.add(key)
    opened++
    let rpc
    try{
      if(sending){rpc=start(project);await rpc.init()}
      else rpc=await getReader()
      const rows=await projectRows(rpc)
      check(rows.some(t=>hash(t.id)===bind.key),409,'Der zugeordnete Hauptchat ist in diesem Projekt nicht verfügbar.')
      if(list)return {chats:rows.map(t=>info(t,bind.key)).sort((a,b)=>Number(b.main)-Number(a.main))}
      const t=rows.find(t=>hash(t.id)===key)
      check(t,410,'Der ausgewählte Chat ist nicht mehr verfügbar.')
      const ref=connect?{key,main:bind.key}:record
      ref.until=Date.now()+30*60000
      const {data:[last]}=await rpc.call('thread/turns/list',query(t.id,'notLoaded'))
      const state=t.status?.type==='active'||last?.status==='inProgress'||(!write&&busy.has(key))?'busy':
        t.canAcceptDirectInput===false?'unavailable':last&&!last.completedAt?'uncertain':'ready'
      const status={chat:info(t,bind.key),state,stamp:stamp(last)}
      if(sending){
        check(input.stamp===status.stamp,409,'Der Verlauf hat sich geändert. Bitte zuerst aktualisieren.')
        check(state==='ready',409,'Die vorige Antwort hat noch kein bestätigtes Ende.')
        await stream(rpc,res,t.id,input)
        return
      }
      // Only paginated Desktop threads with an actual queue support this.
      // Checking the queue never starts, resumes or interrupts a turn.
      const detailed=t.historyMode==='paginated'
      status.detailed=detailed
      status.ticket=null;status.waiting=0;status.canQueue=false
      if(detailed){
        const queueState=await rpc.call('thread/queue/list',{threadId:t.id,limit:40}).catch(()=>null)
        if(queueState?.data){
          status.canQueue=state!=='unavailable'
          status.waiting=queueState.data.length
          const own=pending.get(key)
          if(own&&!queueState.data.some(q=>q.id===own.id)&&!queueState.nextCursor)pending.delete(key)
          if(pending.has(key))status.ticket=pending.get(key).ticket
        }
      }
      if(cancel){
        const current=pending.get(key)
        check(current&&current.ticket===input.ticket&&status.ticket===input.ticket,409,'Die Nachricht ist nicht mehr in der Warteschlange.')
        const result=await rpc.call('thread/queue/delete',{threadId:t.id,queuedSubmissionId:current.id})
        check(result.deleted,409,'Codex konnte die Nachricht nicht mehr zurücknehmen.')
        pending.delete(key)
        return {cancelled:true}
      }
      if(queue){
        check(input.stamp===status.stamp&&['busy','uncertain'].includes(state)&&status.canQueue,409,'Status geändert. Bitte erneut prüfen.')
        check(!pending.has(key),409,'Eine Nachricht aus AI Studios wartet bereits.')
        const {queuedSubmission:q}=await rpc.call('thread/queue/add',{threadId:t.id,input:partsFor(input),clientUserMessageId:randomUUID()})
        check(q?.id,502,'Keine Bestätigung der Warteschlange. Bitte den Verlauf prüfen.')
        const ticket=randomUUID()
        pending.set(key,{ticket,id:q.id})
        return {queued:true,ticket}
      }
      if(action==='check'){
        if(detailed&&last){
          if(ref.stamp!==status.stamp)return {...status,changed:true}
          if(ref.next&&ref.next.ack===input.ack){ref.anchor=ref.next.anchor;ref.next=null}
          const delta=await newItems(rpc,t.id,last.id,ref).catch(()=>({changed:true}))
          return {...status,...delta}
        }
        const page=await rpc.call('thread/turns/list',query(t.id,'summary'))
        return {...status,changed:hash(JSON.stringify(messages(page.data)))!==ref.digest}
      }
      const older=action==='older'
      if(older)check(ref.cursor||ref.before,400,'Keine ältere Seite verfügbar.')
      const page=older&&ref.before?{data:ref.page,nextCursor:ref.cursor}:
        await rpc.call('thread/turns/list',{...query(t.id,detailed?'notLoaded':'summary',older?ref.cursor:undefined),limit:5})
      if(!older)check(stamp(page.data[0])===status.stamp,409,'Der Verlauf ändert sich gerade. Bitte erneut laden.')
      let visibleMessages
      if(detailed)visibleMessages=await recent(rpc,t.id,page,ref,older)
      else{
        visibleMessages=messages(page.data)
        ref.cursor=page.nextCursor
        if(!older)ref.digest=hash(JSON.stringify(visibleMessages))
      }
      if(!older){ref.stamp=status.stamp;ref.next=null}
      if(connect){
        if(sessions.size>=40)sessions.delete(sessions.keys().next().value)
        status.token=randomUUID();sessions.set(status.token,ref)
      }
      return {...status,messages:visibleMessages,more:!!(ref.cursor||ref.before)}
    }catch(error){
      if(res?.headersSent){res.end();return}
      if(error.status)throw error
      check(false,503,offline)
    }finally{
      if(write)busy.delete(key)
      opened--
      if(sending)rpc?.close()
      else releaseReader()
    }
  }
}
