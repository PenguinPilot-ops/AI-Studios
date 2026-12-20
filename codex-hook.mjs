import fs from 'node:fs'; import {join} from 'node:path'; import {record,dir} from './events.mjs'
import {createHash} from 'node:crypto'
import {binding,hash,sameRoot} from './codex-quelle.mjs'
// Keine Prompt-, Ausgabe-, Pfad- oder Argumentdaten speichern bzw. zurückgeben.
try {
 let raw=''
 process.stdin.setEncoding('utf8')
 for await(const part of process.stdin){raw+=part;if(raw.length>4_000_000)process.exit(0)}
 const {hook_event_name:event,tool_name:tool,turn_id,session_id,agent_id,cwd}=JSON.parse(raw)
 const valid=s=>typeof s==='string'&&s.trim().length>0&&s.length<=256
 if(!valid(session_id)||!valid(event))process.exit(0)
 const run=valid(turn_id)?createHash('sha256').update(session_id+'/'+turn_id).digest('hex').slice(0,16):undefined
 const task= /apply_patch|write_file|edit_file/i.test(tool)?'Datei bearbeiten':/bash|shell|exec_command/i.test(tool)?'Terminal verwenden':/search|web|browse/i.test(tool)?'Recherchieren':/read|list/i.test(tool)?'Informationen lesen':'Werkzeug verwenden'
 const file=join(dir,'floors.json'),b=binding(),key=hash(session_id)
 if(b&&(key!==b.key||!sameRoot(cwd,b.root)))process.exit(0)
 // Unzugeordnete Legacy-Sitzungen behalten ihr lokales Präfix. Der Server
 // schließt sie und ihre Mitarbeiter vom Studio-Feed aus.
 const id=b?'codex':(fs.existsSync(file)?JSON.parse(fs.readFileSync(file)):[]).find(f=>f.key===key)?.id||'c-'+key
 if(valid(agent_id)&&agent_id!==session_id&&['SubagentStart','SubagentStop'].includes(event)){
  const start=event==='SubagentStart'
  record({id:'s-'+hash(agent_id),parent:id,type:start?'start':'end',state:start?'working':'stopped',task:start?'Subagent gestartet':'Subagent beendet',run},'hook')
 }
 const mapping={
   UserPromptSubmit:['start','working','Anfrage eingegangen'],
   PreToolUse:['status','working',task],
   PostToolUse:['status','working','Werkzeugaufruf beendet'],
   PermissionRequest:['status','waiting','Freigabe angefragt'],
   Stop:['end','stopped','Antwort beendet'],
   Interrupt:['end','stopped','Arbeit unterbrochen']
 }
 if(Object.hasOwn(mapping,event)){
   const [type,state,activity]=mapping[event]
   record({type,state,task:activity,id,run},'hook')
 }
} catch {} // Eine fehlende Anzeige darf keine Sitzung blockieren.

