import {existsSync,mkdirSync,readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {dir} from './events.mjs'
import {locked} from './storage.mjs'
import {binding,connect,hash,sameRoot} from './codex-quelle.mjs'

const folder=({key,root})=>join(dir,'agenten',key+'-'+hash(root))
const role=id=>typeof id==='string'&&/^[a-z][a-z0-9-]{0,22}$/.test(id)&&
  !/^(?:codex$|herbert$|dot$|post$|[sc]-)/.test(id)

// Nur explizit gewählte Studio-Kürzel, niemals Namen oder Rollen aus Chats.
export function names(b){
  const out=new Map()
  if(!b||!existsSync(folder(b)))return out
  const seen=new Set()
  for(const name of readdirSync(folder(b))){
    if(!/^[a-f0-9]{12}\.json$/.test(name))continue
    try{
      const {id}=JSON.parse(readFileSync(join(folder(b),name),'utf8'))
      if(!role(id))continue
      if(seen.has(id)){
        for(const [k,v] of out)if(v===id)out.delete(k)
      }else out.set('s-'+name.slice(0,12),id)
      seen.add(id)
    }catch{} // Ein unvollständiger Eintrag erzeugt keine falsche Zuordnung.
  }
  return out
}

export function studioEvents(events){
  try{
    const aliases=names(binding())
    if(aliases.size)return events.map(e=>e.source==='hook'&&e.parent==='codex'&&aliases.has(e.id)
      ?{...e,id:aliases.get(e.id)}:e)
  }catch{}
  return events
}

export async function assign(id){
  const thread=process.env.CODEX_THREAD_ID,b=binding()
  if(!role(id)||!b||!thread||!sameRoot(process.cwd(),b.root)||hash(thread)===b.key)return false
  const known=names(b),seat='s-'+hash(thread)
  if(known.has(seat))return known.get(seat)===id
  if([...known.values()].includes(id))return false
  const client=connect(b)
  try{
    await client.init()
    if(!await client.main())return false
    const {rows}=await client.agents(thread)
    if(rows.length!==1||rows[0].threadId!==thread)return false
    return locked('zuordnung',()=>{
      const current=names(b)
      if(current.has(seat))return current.get(seat)===id
      if([...current.values()].includes(id))return false
      mkdirSync(folder(b),{recursive:true})
      const file=join(folder(b),hash(thread)+'.json')
      writeFileSync(file,JSON.stringify({id}),{flag:'wx',mode:0o600})
      return true
    })
  }finally{client.close()}
}
