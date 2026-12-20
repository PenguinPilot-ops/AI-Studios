import {record,read} from './events.mjs'
// Publish the reviewed project brief only. No chat access, parsing or external services.
let text=''
process.stdin.setEncoding('utf8')
for await(const chunk of process.stdin){text+=chunk;if(text.length>5000)process.exit(1)}
try{
 const {task,note}=JSON.parse(text)
 if(!read().some(e=>e.type==='prompt'&&e.note===note)){
   record({type:'prompt',id:'codex',task,note},'dev-prompt')
   console.log('Auftrag auf der lokalen Prompt-Tafel eingetragen.')
 } else console.log('Bereits vorhanden.')
}catch{console.error('Nur geprüfte, kurze Projektaufträge ohne sensible Inhalte verwenden.');process.exitCode=1}
