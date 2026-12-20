import {execFileSync,spawn} from 'node:child_process'
import {createHash} from 'node:crypto'
import {existsSync,readFileSync} from 'node:fs'
import {delimiter,isAbsolute,join,relative,resolve} from 'node:path'
import {createInterface} from 'node:readline'
import {dir} from './events.mjs'
import {createUsage} from './usage.mjs'

export const hash=s=>createHash('sha256').update(s).digest('hex').slice(0,12)
export const sameRoot=(a,b)=>typeof a==='string'&&isAbsolute(a)&&relative(a,b)===''
export function binding(){
  const file=join(dir,'live.json')
  if(!existsSync(file))return null
  const {key,root}=JSON.parse(readFileSync(file,'utf8'))
  if(!/^[a-f0-9]{12}$/.test(key)||typeof key!=='string'||
     (root!==undefined&&(typeof root!=='string'||!isAbsolute(root))))throw Error('Ungültige Zuordnung')
  return {key,root:resolve(root||process.cwd())}
}

// Beim Start über den Explorer fehlt häufig der temporäre PATH der Codex-App.
// Windows soll nie eine gleichnamige Datei im Arbeitsordner starten.
let installed
export function executable(root){
  if(process.env.STUDIO_CODEX){
    if(!isAbsolute(process.env.STUDIO_CODEX))throw Error('Absoluter CLI-Pfad benötigt')
    return process.env.STUDIO_CODEX
  }
  if(process.platform!=='win32')return 'codex'
  if(installed&&existsSync(installed))return installed
  for(const entry of (process.env.PATH||'').split(delimiter)){
    if(!isAbsolute(entry)||sameRoot(entry,root)||sameRoot(entry,process.cwd()))continue
    const file=join(entry,'codex.exe')
    if(existsSync(file))return installed=file
  }
  const shell=join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
  const path=execFileSync(shell,['-NoProfile','-NonInteractive','-Command',
    '(Get-AppxPackage -Name OpenAI.Codex | Select-Object -First 1).InstallLocation'],
    {windowsHide:true,stdio:['ignore','pipe','ignore'],encoding:'utf8',timeout:3000}).trim()
  if(!isAbsolute(path))throw Error('Codex fehlt')
  return installed=join(path,'app','resources','codex.exe')
}

// Lokale, rein lesende stdio-Verbindung. Keine Sitzungen fortsetzen und keine
// Benachrichtigungen, Fehlermeldungen oder sonstigen Freitexte weiterreichen.
export function connect({root,key},onExit=()=>{}){
  const exe=executable(root)
  const cp=spawn(exe,['app-server','--stdio'],{cwd:root,windowsHide:true,stdio:['pipe','pipe','ignore']})
  const pending=new Map()
  let closed=false,seq=0
  function close(){
    if(closed)return
    closed=true
    for(const {reject,timer} of pending.values()){clearTimeout(timer);reject(Error('Status getrennt'))}
    pending.clear()
    cp.stdin.end()
    setTimeout(()=>{if(cp.exitCode===null)cp.kill()},800).unref()
    onExit()
  }
  cp.on('error',close);cp.on('exit',close);cp.stdin.on('error',close);cp.stdout.on('error',close)
  createInterface({input:cp.stdout}).on('line',line=>{
    if(closed)return
    try{
      const {id,result,method}=JSON.parse(line)
      const p=pending.get(id)
      if(method||!p)return
      pending.delete(id);clearTimeout(p.timer)
      if(result)p.resolve(result)
      else p.reject(Error('Status nicht verfügbar'))
    }catch{close()}
  })
  function call(method,params){
    return new Promise((resolve,reject)=>{
      if(closed)return reject(Error('Status getrennt'))
      const id=++seq,timer=setTimeout(close,13000)
      pending.set(id,{resolve,reject,timer})
      cp.stdin.write(JSON.stringify({id,method,params})+'\n')
    })
  }
  async function init(){
    await call('initialize',{clientInfo:{name:'ai_studios_status',title:'AI Studios',version:'1.0'},capabilities:{experimentalApi:true}})
    cp.stdin.write('{"method":"initialized"}\n')
  }
  const scope={cwd:root,currentAccountOnly:true,useStateDbOnly:true,sortKey:'updated_at'}
  const usage=createUsage()
  let session=process.env.CODEX_THREAD_ID,usageFile
  if(!session||hash(session)!==key)session=null
  // Ein aktiver Einsatz kann hinter vielen kürzlich beendeten stehen.
  // Beim Umblättern kann die Sortierung wechseln, daher über die ID abgleichen.
  async function list(params,accept,first=false){
    const rows=new Map(),seen=new Set()
    let cursor
    for(let page=0;page<4;page++){
      let r
      try{r=await call('thread/list',{...scope,...params,cursor})}
      catch(error){
        if(first||!page)throw error
        break // Nur erfolgreich gelesene Seiten anzeigen.
      }
      for(const t of r.data.slice(0,params.limit??40)){
        if(typeof t?.id!=='string'||!t.id||rows.has(t.id)||!sameRoot(t.cwd,root)||!accept(t))continue
        rows.set(t.id,status(t))
        if(first)return {rows:[...rows.values()],more:false}
      }
      cursor=r.nextCursor
      if(!cursor||typeof cursor!=='string'||seen.has(cursor)||params.includedThreadIds)break
      seen.add(cursor)
    }
    return {rows:[...rows.values()],more:!!cursor}
  }
  async function main(){
    const filter=session?{includedThreadIds:[session]}:{limit:40}
    // Vorschau, Titel, Pfade, Namen usw. bleiben außerhalb der Statusansicht.
    const {rows:[row]}=await list(filter,t=>{
      if(hash(t.id)!==key||t.parentThreadId||t.attachedToThreadId)return false
      usageFile=t.path
      return true
    },true)
    if(!row)return null
    session=row.threadId
    return row
  }
  async function agents(only){
    if(!session)throw Error('Hauptsitzung fehlt')
    const filter=only?{includedThreadIds:[only]}:{limit:24}
    // Auch beim Einsatz anderer CLI-Versionen muss die Elternkennung stimmen.
    return list({...filter,parentThreadId:session,sourceKinds:['subAgent','subAgentThreadSpawn']},
      t=>t.id!==session&&t.parentThreadId===session&&(!only||t.id===only),!!only)
  }
  async function turn(threadId){
    const r=await call('thread/turns/list',{threadId,itemsView:'notLoaded',limit:1,sortDirection:'desc'})
    const t=r.data[0]
    if(!t||t.itemsView!=='notLoaded')return {}
    const begin=seconds(t.startedAt),end=seconds(t.completedAt)
    // Ein separater App-Server kann einen laufenden Desktop-Auftrag als
    // interrupted ohne Endzeit sehen. Daraus folgt kein bestätigtes Ende.
    const finished=end&&(!begin||end>=begin)&&['completed','interrupted','failed'].includes(t.status)?t.status:null
    return {begin,end:finished?end:null,finished,running:t.status==='inProgress'&&!!begin&&begin<=Date.now()&&t.completedAt==null}
  }
  return {init,main,agents,turn,close,usage:()=>usage(usageFile,session,()=>call('account/rateLimits/read',{}))}
}
const seconds=x=>Number.isSafeInteger(x)&&x>0&&x<1e10?x*1000:null
function status(t){
  return {threadId:t.id,updated:seconds(t.updatedAt),active:t.status?.type==='active'}
}
