import fs from 'node:fs'
import {join,resolve,dirname,extname,relative,isAbsolute} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash,randomBytes} from 'node:crypto'
import {dir} from './events.mjs'
import {locked,replace,requireValid as check} from './storage.mjs'

export const vault=resolve(process.env.STUDIO_VAULT || (process.env.STUDIO_DATA?join(dir,'Workflow'):fileURLToPath(new URL('./Workflow/',import.meta.url))))
export const canvas=join(vault,'AI Studios.canvas')
export const MAX_IMAGE=10*1024*1024, MAX_GRAPH=16*1024*1024
export const id=()=>randomBytes(8).toString('hex')
const hash=b=>createHash('sha256').update(b).digest('hex')
const backups=join(dir,'sicherungen')
const boardNames={default:'AI Studios',alpha:'AI Studios Alpha',beta:'AI Studios Beta',bugs:'Bugs und Fixes'}
const boardPath=board=>join(vault,boardNames[board]+'.canvas')
export function listBoards(){
 const split=['alpha','beta'].every(board=>fs.statSync(boardPath(board),{throwIfNoEntry:false})?.isFile())
 const active=split?'beta':'default'
 return {active,boards:(split?['alpha','beta',...((fs.statSync(boardPath('bugs'),{throwIfNoEntry:false})?.isFile())?['bugs']:[])]:['default']).map(id=>({id,name:boardNames[id]}))}
}
function resolveBoard(requested){
 const {active,boards}=listBoards()
 if(requested===null||requested===undefined)return active
 check(boards.some(b=>b.id===requested),404,'Tafel nicht gefunden.')
 return requested
}
const boardLink=path=>'obsidian://open?path='+encodeURIComponent(path)
const safeColor=c=>typeof c==='string' && /^#[0-9a-f]{6}$/i.test(c)
const extensions={'.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp','.gif':'image/gif'}
function within(root,path){
  const rel=relative(root,path)
  check(rel && !rel.startsWith('..')&&!isAbsolute(rel),403)
}
function safeFile(name){
  check(typeof name==='string' && name.split('/').every(part=>part.length && !/^[.]|[\\<>:"|?*\x00-\x1f]|[. ]$/.test(part)),403)
  const file=join(vault,name)
  within(vault,file)
  if(fs.existsSync(file))within(fs.realpathSync(vault),fs.realpathSync(file))
  return file
}
function asset(buf,ext){
  const folder=join(vault,'Bilder')
  fs.mkdirSync(folder,{recursive:true})
  within(fs.realpathSync(vault),fs.realpathSync(folder))
  const name='Bilder/'+hash(buf)+ext
  const path=safeFile(name)
  if(!fs.existsSync(path))fs.writeFileSync(path,buf,{flag:'wx',mode:0o600})
  return name
}
function detect(b){
  if(b.length<12)return
  if(b.subarray(0,8).toString('hex')==='89504e470d0a1a0a')return '.png'
  if(b.subarray(0,3).toString('hex')==='ffd8ff')return '.jpg'
  if(['GIF87a','GIF89a'].includes(b.subarray(0,6).toString()))return '.gif'
  if(b.subarray(0,4).toString()==='RIFF'&&b.subarray(8,12).toString()==='WEBP')return '.webp'
}
export function image(buf){
  check(buf.length<=MAX_IMAGE,413,'Bild maximal 10 MiB.')
  const ext=detect(buf)
  check(ext,415,'PNG, JPEG, GIF oder WebP wählen.')
  return {file:asset(buf,ext)}
}
function draw(n){
  const {color,width,points}=n.studioStroke
  check(safeColor(color)&&Number.isFinite(width)&&width>0&&width<=512)
  check(Array.isArray(points)&&points.length>0&&points.length<=20000&&points.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)))
  const coords=points.map(p=>p.join(',')).join(' ')
  const hw=n.studioViewBox??[n.width,n.height]
  check(Array.isArray(hw)&&hw.length===2&&hw.every(x=>Number.isFinite(x)&&x>0))
  n.studioViewBox=hw
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+hw[0]+'" height="'+hw[1]+'" viewBox="0 0 '+hw.join(' ')+'"><polyline points="'+coords+' '+points.at(-1).join(',')+'" stroke="'+color+'" stroke-width="'+width+'" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>'
  return Buffer.from(svg)
}
export function readAsset(name,graph){
  const node=graph ? graph.nodes.find(n=>n.type==='file'&&n.file===name)
    : listBoards().boards.map(b=>getGraph(null,b.id)).flatMap(g=>g.nodes).find(n=>n.type==='file'&&n.file===name)
  check(node,404)
  const path=safeFile(name),ext=extname(name).toLowerCase()
  if(ext==='.svg'&&node.studioStroke)return {buf:draw(node),mimeType:'image/svg+xml'}
  check(Object.hasOwn(extensions,ext),415)
  const stat=fs.statSync(path,{throwIfNoEntry:false})
  check(stat?.isFile()&&stat.size<=MAX_IMAGE,404)
  const buf=fs.readFileSync(path)
  check(extensions[detect(buf)]===extensions[ext],415)
  return {buf,mimeType:extensions[ext]}
}
function normalized(document,write=false){
  check(document&&typeof document==='object'&&!Array.isArray(document))
  const {nodes=[],edges=[]}=document
  check(Array.isArray(nodes)&&Array.isArray(edges)&&nodes.length<=10000&&edges.length<=30000)
  const keys=new Set(), connections=new Set()
  for(const n of nodes){
    check(n&&typeof n.id==='string'&&n.id&&!keys.has(n.id))
    keys.add(n.id)
    check(['text','group','link','file'].includes(n.type))
    for(const k of ['x','y','width','height']){
      check(Number.isFinite(n[k]))
      n[k]=Math.round(n[k])
    }
    check(n.width>0&&n.height>0)
    if(n.type==='text')check(typeof n.text==='string')
    if(n.type==='link')check(typeof n.url==='string')
    if(n.type==='file'){
      if(n.studioStroke){
        const buf=draw(n)
        if(write)n.file=asset(buf,'.svg')
      }
      safeFile(n.file)
    }
  }
  for(const e of edges){
    check(e&&typeof e.id==='string'&&e.id&&!connections.has(e.id)&&keys.has(e.fromNode)&&keys.has(e.toNode))
    connections.add(e.id)
  }
  return {...document,nodes,edges}
}
export function setup(){
  fs.mkdirSync(vault,{recursive:true})
  if(listBoards().active==='default'&&!fs.existsSync(canvas)){
    fs.writeFileSync(canvas,'{"nodes":[],"edges":[]}\n',{flag:'wx'})
  }
}
function bytes(canvas){
  check(fs.statSync(canvas,{throwIfNoEntry:false})?.size<=MAX_GRAPH,409,'Tafel fehlt oder ist zu groß.')
  return fs.readFileSync(canvas)
}
export function getGraph(since,requested){
  const path=boardPath(resolveBoard(requested))
  const raw=bytes(path),rev=hash(raw)
  if(since===rev)return null
  let document
  try{
    document=JSON.parse(raw.toString().replace(/^\uFEFF/,''))
    check(document && ('nodes' in document || 'edges' in document))
    document=normalized(document)
  }catch{check(false,409,'Die Tafel ist noch nicht vollständig lesbar. Keine Änderung gespeichert.')}
  return {...document,rev,obsidianUrl:boardLink(path)}
}
export function putGraph(input,requested){
  return locked('canvas',()=>{
    const path=boardPath(resolveBoard(requested))
    const {rev,obsidianUrl,...graph}=input
    const old=bytes(path),assertCurrent=b=>check(hash(b)===rev,409,'Tafel extern geändert. Erst neu einlesen.')
    assertCurrent(old)
    check(Array.isArray(graph.nodes)&&Array.isArray(graph.edges))
    const result=normalized(graph,true)
    const raw=JSON.stringify(result,null,2)+'\n'
    check(Buffer.byteLength(raw)<=MAX_GRAPH,413,'Tafel maximal 16 MiB.')
    if(hash(raw)!==rev){
      fs.mkdirSync(backups,{recursive:true})
      const name=Date.now()+'-'+rev.slice(0,12)+'.canvas'
      fs.writeFileSync(join(backups,name),old,{mode:0o600})
      replace(path,raw,()=>assertCurrent(bytes(path)))
      for(const file of fs.readdirSync(backups).filter(f=>/^\d{13}-[a-f0-9]{12}\.canvas$/.test(f)).sort().slice(0,-25)){
        fs.unlinkSync(join(backups,file))
      }
    }
    return {...result,rev:hash(raw),obsidianUrl:boardLink(path)}
  })
}
