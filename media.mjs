// Workflow 1.0 • local vault picker. The server calls this only from its
// same-origin POST handler. No remote fetch, shell, or Obsidian plugin execution.
import fs from 'node:fs'
import {isUtf8} from 'node:buffer'
import {join,extname,relative,isAbsolute} from 'node:path'
import {vault,image,MAX_IMAGE} from './graph.mjs'
import {requireValid as check} from './storage.mjs'

export const MAX_MEDIA=24*1024*1024
const MAX_TEXT=512*1024
const kinds={'.md':'note','.base':'base','.pdf':'pdf','.mp3':'audio','.wav':'audio','.ogg':'audio','.m4a':'audio',
  '.png':'image','.jpg':'image','.jpeg':'image','.gif':'image','.webp':'image'}
const mediaTypes={'.pdf':'application/pdf','.mp3':'audio/mpeg','.wav':'audio/wav','.ogg':'audio/ogg','.m4a':'audio/mp4'}
const ext=name=>extname(name).toLowerCase()
const part=s=>s&&s.length<=220&&!/^[. ~]|[. ]$|[\\<>:"|?*\x00-\x1f\x7f]|^(?:con|nul|prn|aux|com[0-9¹²³]|lpt[0-9¹²³])(?:\.|$)/i.test(s)
function local(name,folder=false){
  check(typeof name==='string'&&name.length<2048,403)
  let path=vault
  if(name===''&&folder)return path
  const root=fs.realpathSync(vault)
  for(const key of name.split('/')){
    check(part(key),403,'Bitte eine Datei aus dem Workflow wählen.')
    path=join(path,key)
    const stat=fs.lstatSync(path,{throwIfNoEntry:false})
    check(stat,404,'Quelle nicht gefunden.')
    check(!stat.isSymbolicLink()&&(stat.isDirectory()||stat.isFile()&&stat.nlink===1),403)
    const rel=relative(root,fs.realpathSync(path))
    check(rel&&!rel.startsWith('..')&&!isAbsolute(rel),403)
  }
  check(folder?fs.statSync(path).isDirectory():fs.statSync(path).isFile(),404,'Quelle nicht gefunden.')
  return path
}

function browse(folder){
  const path=local(folder,true)
  const items=[]
  for(const entry of fs.readdirSync(path,{withFileTypes:true})){
    const kind=entry.isDirectory()?'folder':entry.isFile()&&kinds[ext(entry.name)]
    if(!kind||!part(entry.name)||entry.isSymbolicLink())continue
    const file=folder?folder+'/'+entry.name:entry.name
    if(kind!=='folder'&&fs.lstatSync(join(path,entry.name),{throwIfNoEntry:false})?.nlink!==1)continue
    items.push({file,kind})
  }
  items.sort((a,b)=>Number(b.kind==='folder')-Number(a.kind==='folder')||a.file.localeCompare(b.file,'de',{numeric:true}))
  return {folder,items}
}

function validate(name,bytes){
  const suffix=ext(name),kind=kinds[suffix]
  check(kind,415,'Dateiformat nicht unterstützt.')
  check(bytes.length<=(kind==='image'?MAX_IMAGE:['note','base'].includes(kind)?MAX_TEXT:MAX_MEDIA),413,'Datei zu groß.')
  if(kind==='note'||kind==='base'){
    check(!bytes.includes(0)&&isUtf8(bytes),415,'Bitte einen UTF-8-Text wählen.')
  }
  const start=bytes.toString('latin1',0,12)
  if(kind==='audio'||kind==='pdf'){
    check(({'.pdf':start.startsWith('%PDF-'),'.wav':/^RIFF....WAVE/s.test(start),'.ogg':start.startsWith('OggS'),
      '.mp3':start.startsWith('ID3')||bytes[0]===255&&(bytes[1]&224)===224,'.m4a':start.slice(4,8)==='ftyp'})[suffix],415,'Inhalt und Dateityp stimmen nicht überein.')
  }
  return kind
}

function read(file){
  check(typeof file==='string'&&kinds[ext(file)],415)
  const path=local(file)
  const kind=kinds[ext(file)]
  const limit=kind==='image'?MAX_IMAGE:['note','base'].includes(kind)?MAX_TEXT:MAX_MEDIA
  check(fs.statSync(path).size<=limit,413,'Datei zu groß.')
  const bytes=fs.readFileSync(path)
  validate(file,bytes)
  return {kind,bytes,path}
}

// Keep heading targets in JSON Canvas subpath notation. Fenced code blocks
// are content, never section markers. Read only names from Bases, not formulas.
function headings(source){
  let fence
  const sections=[]
  for(const line of source.split(/\r?\n/)){
    const code=/^ {0,3}(\x60{3,}|~{3,})/.exec(line)?.[1]
    if(code){
      if(!fence)fence=code
      else if(code.startsWith(fence))fence=null
      continue
    }
    if(fence)continue
    const h=/^ {0,3}#{1,6}\s+(.+?)\s*$/.exec(line)?.[1]?.replace(/\s+#+$/,'')
    if(h)sections.push('#'+h)
    const block=/(?:^|\s)\^([a-z0-9-]+)\s*$/i.exec(line)?.[1]
    if(block)sections.push('#^'+block)
  }
  return [...new Set(sections)]
}
function views(source){
  const names=[]
  let active=false
  for(const line of source.split(/\r?\n/)){
    if(/^views:\s*(?:#.*)?$/.test(line)){active=true;continue}
    if(/^[^\s#-]/.test(line))active=false
    if(!active)continue
    const name=/^\s*(?:-\s+)?name:\s*(.+?)\s*$/.exec(line)?.[1]?.replace(/^(['"])(.*)\1$/,'$2')
    if(name)names.push('#'+name)
  }
  return [...new Set(names)]
}
function inspect(file){
  const {kind,bytes,path}=read(file)
  const result={file,kind,size:bytes.length,obsidianUrl:'obsidian://open?path='+encodeURIComponent(path)}
  if(kind==='note'||kind==='base'){
    result.text=bytes.toString('utf8').replace(/^\uFEFF/,'')
    result.sections=(kind==='note'?headings:views)(result.text)
  }
  return result
}

function store(name,bytes){
  check(typeof name==='string'&&part(name)&&!name.includes('/'),400,'Bitte einen einfachen Dateinamen wählen.')
  const kind=validate(name,bytes)
  if(kind==='image')return {kind,...image(bytes)}
  const folder=kind==='note'?'Notizen':'Medien'
  try {fs.mkdirSync(join(vault,folder))}
  catch(e){if(e.code!=='EEXIST')throw e}
  const path=join(local(folder,true),name)
  try {fs.writeFileSync(path,bytes,{flag:'wx',mode:0o600})}
  catch(e){
    if(e.code==='EEXIST')check(false,409,'Dateiname schon vergeben. Andere Bezeichnung oder vorhandene Datei wählen.')
    throw e
  }
  return {file:folder+'/'+name,kind}
}

export function studioMedia(req,res,params,bytes){
  check(req.method==='POST'&&bytes.length<=MAX_MEDIA)
  const headers={'Cache-Control':'no-store','Cross-Origin-Resource-Policy':'same-origin','X-Content-Type-Options':'nosniff',
    'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; sandbox"}
  function json(data){
    res.writeHead(200,{...headers,'Content-Type':'application/json; charset=utf-8'})
    res.end(JSON.stringify(data))
  }
  const type=req.headers['content-type']?.split(';')[0]
  if(params.has('upload')){
    check(type==='application/octet-stream',415)
    return json(store(params.get('upload'),bytes))
  }
  check(type==='application/json',415)
  check(bytes.length<=MAX_TEXT*6+4096,413)
  const {action,file,folder,name,text}=JSON.parse(bytes.toString())||{}
  if(action==='browse')return json(browse(folder??''))
  if(action==='inspect')return json(inspect(file))
  if(action==='convert'){
    check(typeof name==='string'&&name.trim()&&typeof text==='string'&&text.trim(),400,'Name und Notiztext angeben.')
    return json(store(name.trim().replace(/\.md$/i,'')+'.md',Buffer.from(text)))
  }
  check(action==='read'&&typeof file==='string'&&mediaTypes[ext(file)],415)
  const content=read(file)
  res.writeHead(200,{...headers,'Content-Type':mediaTypes[ext(file)],'Content-Disposition':'attachment'})
  res.end(content.bytes)
}
