import {chatStatus,sendChat,MAX_CHAT} from './chat.mjs'
import {createProjectChat,setupChats} from './project-chat.mjs'
import {studioMedia,MAX_MEDIA} from './media.mjs'
import {monitor} from './codex-live.mjs'
import {studioEvents} from './codex-agenten.mjs'
import {join} from 'node:path'
import http from 'node:http'
import fs from 'node:fs'
import {read,record,log,dir} from './events.mjs'
import {spawn} from 'node:child_process'
import {jobs} from './jobs.mjs'
import {createDispatcher} from './auftraege.mjs'
import {getGraph,putGraph,readAsset,image,setup,listBoards,MAX_IMAGE,MAX_GRAPH} from './graph.mjs'
import {fileURLToPath} from 'node:url'
import {requireValid as check,locked} from './storage.mjs'

const port=Number(process.env.STUDIO_PORT||4318)
const host='127.0.0.1:'+port, origin='http://'+host
const debug=process.argv.includes('--dev')
const files={'/':'index.html','/hilfe':'../Liesmich.md','/conversations.js':'conversations.js','/conversations.css':'conversations.css'}
const projectChat=createProjectChat()
files['/setup.js']='setup.js'
files['/setup.css']='setup.css'
files['/usage.js']='usage.js'
files['/usage.css']='usage.css'
for(const name of ['format.js','format.css','media.js','media.css','workflow-tools.js','workflow-tools.css'])files['/'+name]=name
for(const name of ['studio.css','editor.css','chat.css','board.js','office.js','app.js','lead-motion.js','c2.js','team.js','chat.js',...(debug?['debug.js']:[])])files['/'+name]=name
// Only serve the packaged studio assets, never arbitrary local paths.
for (const name of fs.readdirSync(new URL('./web/c2/',import.meta.url))) {
  if (/^(?:manifest\.json|(?:codex|herbert|missing|K\d+|empty\d+)\.png)$/.test(name)) files['/c2/'+name]='c2/'+name
}
for (const who of ['codex','herbert']) {
  for (const art of ['neutral.png','turn.webp','cute.png','angry.png','thinking.png','lookup.png','lookdown.png','curious.png','blink.png']) {
    const file='c2/lead/'+who+'/'+art
    files['/'+file]=file
  }
}
files['/codex.png']='c2/codex.png'
// Keep existing browser windows working while the office view is updated.
for (const name of ['art.js','neon.css','tafel.js',...fs.readdirSync(new URL('./web/',import.meta.url)).filter(n=>n.endsWith('.png'))]) files['/'+name]=name

setup()
fs.mkdirSync(dir,{recursive:true})
let codex=monitor()
const bindingFile=join(dir,'live.json')
const autoFile=join(dir,'projektchat.json')
const configured=()=>fs.existsSync(bindingFile)||fs.existsSync(autoFile)
async function initialSetup(input){
  check(['discover','connect'].includes(input?.action))
  const fresh=()=>check(!configured(),409,'Eine Zuordnung besteht bereits. Sie bleibt erhalten.')
  fresh()
  const status=await chatStatus()
  check(status.ready,503,status.reason)
  const chats=await setupChats()
  if(input.action==='discover')return {chats}
  check(input.confirm===true&&chats.some(c=>c.key===input.key),409,'Bitte den Projektchat erneut auswählen.')
  const key=input.key
  locked('setup',()=>{
    fresh()
    const options={flag:'wx',mode:0o600}
    fs.writeFileSync(bindingFile,JSON.stringify({key,root:fileURLToPath(new URL('.',import.meta.url))}),options)
    try {fs.writeFileSync(autoFile,JSON.stringify({key,auto:true}),options)}
    catch(err){fs.unlinkSync(bindingFile);throw err}
  })
  codex.close?.()
  codex=monitor()
  notify()
  return {configured:true}
}
let cache=[],stamp
function events(){
 const file=fs.statSync(log,{throwIfNoEntry:false})
 const version=file?.mtimeMs+'-'+file?.size
 if(stamp!==version){cache=read();stamp=version}
 return studioEvents(cache.filter(e=>!e.id?.startsWith('c-')&&!e.parent?.startsWith('c-')))
}
const clients=new Set()
function notify(){
  for(const client of clients)client.write('data: changed\n\n')
}
const dispatcher=createDispatcher({notify})
function handoffs(){
  try{
    return jobs().jobs.filter(j=>j.cardId).map(({id,cardId,state})=>({id,cardId,state}))
  }catch{return null}
}
fs.watchFile(log,{interval:200,persistent:false},notify)
setInterval(()=>{for(const client of clients)client.write(': keepalive\n\n')},20000).unref()

async function body(req,limit){
  let bytes=0,parts=[]
  for await(const chunk of req){
    bytes+=chunk.length
    check(bytes<=limit,413)
    parts.push(chunk)
  }
  return Buffer.concat(parts)
}

const server=http.createServer(async(req,res)=>{
 const send=(status,body='',type='text/plain')=>{
  res.writeHead(status,{'Content-Type':type+(type.startsWith('image/')?'':'; charset=utf-8'),'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'",'Cross-Origin-Resource-Policy':'same-origin','Referrer-Policy':'no-referrer'})
  res.end(body)
 }
 const json=(obj,status=200)=>send(status,JSON.stringify(obj),'application/json')
 if(req.headers.host!==host || (req.headers.origin && req.headers.origin!==origin) || req.headers['sec-fetch-site']==='cross-site')return send(403)
 try{
  const {pathname:path,searchParams}=new URL(req.url,origin)
  if(req.method==='GET'){
   if(path==='/api/live'){
     res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'})
     res.write('retry: 2000\ndata: connected\n\n')
     clients.add(res)
     res.on('close',()=>clients.delete(res))
     return
   }
   if(path==='/api/state')return json({codex:codex(),events:events(),handoffs:handoffs(),now:Date.now()})
   if(path==='/api/usage')return json(await codex.usage?.()??{connected:false})
   if(path==='/api/setup')return json({configured:configured()})
   if(path==='/api/chat')return json({...await chatStatus(),dispatch:true})
   if(path==='/api/jobs')return json(jobs())
   if(path==='/api/boards')return json(listBoards())
   if(path==='/api/graph'){
     const doc=getGraph(searchParams.get('since'),searchParams.get('board'))
     return doc?json(doc):send(204)
   }
   if(path.startsWith('/api/files/')){
     const {buf,mimeType}=readAsset(decodeURIComponent(path.slice(11)))
     return send(200,buf,mimeType)
   }
   if(Object.hasOwn(files,path)){
    const name=files[path],ext=name.split('.').pop()
    const packaged=new URL('./web/'+name,import.meta.url)
    if(name.startsWith('c2/lead/')&&!fs.existsSync(packaged))return send(404)
    let content=fs.readFileSync(packaged)
    if(debug&&path==='/')content=content.toString().replace('</body>','<script src="debug.js"></script></body>')
    return send(200,content,{html:'text/html',css:'text/css',js:'text/javascript',md:'text/plain',json:'application/json',png:'image/png',webp:'image/webp'}[ext])
   }
   return send(404)
  }
  if(req.method==='POST' && req.headers.origin===origin){
    if(path==='/api/media')return studioMedia(req,res,searchParams,await body(req,MAX_MEDIA))
    if(path==='/api/images')return json(image(await body(req,MAX_IMAGE)),201)
    check(req.headers['content-type']?.split(';')[0]==='application/json',415)
    const input=JSON.parse((await body(req,path==='/api/graph'?MAX_GRAPH:['/api/chat','/api/project-chat'].includes(path)?MAX_CHAT:4096)).toString())
    if(path==='/api/setup')return json(await initialSetup(input))
    if(path==='/api/project-chat'){
      const result=await projectChat(input,res)
      if(!res.headersSent&&!res.destroyed)return json(result)
      return
    }
    if(path==='/api/chat')return json(await sendChat(input,res))
    if(path==='/api/dispatch')return json(await dispatcher.send(input))
    if(path==='/api/graph')return json(putGraph(input,searchParams.get('board')))
    if(path==='/api/jobs'){
      check(['create','cancel'].includes(input.action))
      return json(jobs(input))
    }
    if(path==='/api/snapshot'){
      const {id,state,task}=input
      check(['codex','dot','herbert'].includes(id))
      record({type:'snapshot',id:id==='dot'?'herbert':id,state,task},'manual')
      return send(201)
    }
  }
  send(403)
 }catch(e){json({error:e.status?e.message:'Eingabe oder Datei prüfen.'},e.status||400)}
})
server.on('error',e=>{
 if(e.code==='EADDRINUSE'&&!process.argv.includes('--open'))process.exit(73)
 if(e.code==='EADDRINUSE')fetch(origin+'/api/state').then(r=>r.json()).then(b=>{if(Array.isArray(b.events))open();else console.error('Port belegt')}).catch(()=>console.error('Port belegt'))
 else console.error(e.message)
})
function open(){
 if(process.argv.includes('--open')&&process.platform==='win32')
   spawn('rundll32.exe',['url.dll,FileProtocolHandler',origin+'/'],{windowsHide:true,stdio:'ignore'}).unref()
}
server.listen(port,'127.0.0.1',()=>{
  try{dispatcher.recover()}catch{console.error('Gespeicherte Aufträge prüfen.')}
  console.log('AI Studios läuft lokal auf '+origin+'   |   Beenden mit Strg+C');open()
})
