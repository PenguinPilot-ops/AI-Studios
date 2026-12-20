import {fileURLToPath} from 'node:url'
import {existsSync,mkdirSync,writeFileSync} from 'node:fs'
const script=fileURLToPath(new URL('./codex-hook.mjs',import.meta.url))
const paths=[process.execPath,script]
if(paths.some(s=>/[\x00-\x1f"$`%!'&]/.test(s)))throw Error('Bitte einen einfachen Ordnernamen wählen.')
let hooks={}
for(const event of ['UserPromptSubmit','PreToolUse','PostToolUse','PermissionRequest','SubagentStart','SubagentStop','Interrupt','Stop']){
 hooks[event]=[{hooks:[{type:'command',command:paths.map(s=>'"'+s+'"').join(' '),timeout:4}]}]
}
const proposal=JSON.stringify({hooks},null,2)+'\n'
const folder=new URL('./.codex/',import.meta.url)
const file=new URL('hooks.json',folder)
if(process.argv.includes('--projekt')&&!existsSync(file)){
  mkdirSync(folder,{recursive:true})
  writeFileSync(file,proposal,{flag:'wx'})
  console.log('Projektdatei .codex/hooks.json vorbereitet. In Codex prüfen und gewünschte Hooks freigeben.')
}else{
  writeFileSync(new URL('./hooks.vorschlag.json',import.meta.url),proposal)
  console.log('hooks.vorschlag.json erstellt. Keine Einstellungen geändert.')
}
