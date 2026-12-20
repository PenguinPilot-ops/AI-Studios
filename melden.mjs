import {record} from './events.mjs'
import {assign} from './codex-agenten.mjs'
let data=process.argv[2]||''
if(!data){
  process.stdin.setEncoding('utf8')
  for await(const part of process.stdin) data+=part
}
try{
  const e=record(JSON.parse(data))
  console.log('Meldung lokal erfasst.')
  if(e.parent==='codex'&&['start','status','end'].includes(e.type)&&process.env.CODEX_THREAD_ID){
    // Eine fehlende CLI darf die lokale Meldung nicht verhindern.
    await assign(e.id).catch(()=>false)
  }
}
catch{console.error('Meldung abgelehnt. Format und Inhalte prüfen.');process.exitCode=1}
