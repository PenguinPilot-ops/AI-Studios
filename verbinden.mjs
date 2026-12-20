import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {dir} from './events.mjs'
import {hash} from './codex-quelle.mjs'
try{
  const id=process.env.CODEX_THREAD_ID
  if(!id)throw Error()
  const key=hash(id)
  const root=resolve(process.argv[2]||process.cwd())
  const path=join(dir,'live.json')
  mkdirSync(dir,{recursive:true})
  if(existsSync(path)&&JSON.parse(readFileSync(path)).key!==key)throw Error()
  writeFileSync(path,JSON.stringify({key,root}),{mode:0o600})
  console.log('Studio-Chat lokal zugeordnet. Beim nächsten Serverstart aktiv.')
}catch{
  console.error('Bitte aus dem lokalen Codex-Hauptchat ausführen und eine vorhandene Zuordnung prüfen.')
  process.exitCode=1
}
