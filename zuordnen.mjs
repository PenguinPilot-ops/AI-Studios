import {assign} from './codex-agenten.mjs'
let ok=false
try{ok=await assign(process.argv[2])}catch{}
if(ok)console.log('Projektmitarbeiter und Studio-Platz zugeordnet.')
else{
  console.error('Keine eindeutige Zuordnung. Bitte aus dem Projektordner im zugehörigen Subagenten mit einem freien Studio-Kürzel ausführen.')
  process.exitCode=1
}
