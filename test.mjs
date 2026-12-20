import {mkdtempSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
const dir=mkdtempSync(join(tmpdir(),'studio-test-'))
for(const [hook_event_name,agent_id] of [['UserPromptSubmit'],['SubagentStart','first'],['SubagentStart','second'],['SubagentStop','first'],['Stop']]){
 let r=spawnSync(process.execPath,[fileURLToPath(new URL('./codex-hook.mjs',import.meta.url))],{env:{...process.env,STUDIO_DATA:dir},input:JSON.stringify({hook_event_name,agent_id,session_id:'private-id',prompt:'private-text',cwd:'private-path'})})
 assert.equal(r.status,0)
}
let text=readFileSync(join(dir,'events.jsonl'),'utf8')
assert(!text.includes('private'))
let rows=text.trim().split('\n').map(s=>JSON.parse(s))
assert.equal(rows.length,5)
assert.equal(rows[1].parent,rows[0].id)
assert.notEqual(rows[1].id,rows[2].id)
assert.equal(rows[1].id,rows[3].id)
assert.equal(rows[3].type,'end')
console.log('OK · Sitzung, zwei Plätze, Stopp, Datenschutz')
