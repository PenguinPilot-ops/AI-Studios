import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,writeFileSync,appendFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {randomUUID} from 'node:crypto'
import {createUsage,limits} from './usage.mjs'

const event=(type,t,fields={})=>JSON.stringify({timestamp:new Date(t).toISOString(),ordinal:t,type:'event_msg',payload:{type,...fields}})+'\n'
const tokens=(t,n)=>event('token_count',t,{info:{total_token_usage:{total_tokens:n*10,input_tokens:n*9,cached_input_tokens:n*8,output_tokens:n}},rate_limits:{limit_id:'codex',primary:{window_minutes:300,used_percent:80,resets_at:9999999999}}})
function fixture(t){
  const home=mkdtempSync(join(tmpdir(),'studio-count-'))
  t.after(()=>rmSync(home,{recursive:true,force:true}))
  mkdirSync(join(home,'sessions'))
  const id=randomUUID(),file=join(home,'sessions','rollout-'+id+'.jsonl')
  const read=createUsage(home)
  return {file,home,id,read:()=>read(file,id),add:line=>appendFileSync(file,line)}
}
test('Startstand, Cache, Wiederholung, Reset und Abbruch',async t=>{
  const {add,read}=fixture(t)
  add(tokens(1,100)+event('task_started',2)+tokens(3,103)+tokens(4,103))
  const a=await read()
  assert.deepEqual(a.sample,{at:3,total:30,input:27,cached:24,output:3})
  assert.equal(a.windows[0].used,80)
  assert.deepEqual(await read(),a)
  add(event('task_complete',5)+event('task_started',6))
  assert.equal((await read()).sample,null)
  add(tokens(7,105)+event('turn_aborted',8))
  const b=await read()
  assert.equal(b.sample.total,20)
  assert.equal(b.end,8)
})
test('Kaltstart über Blockgrenzen und nur vollständige Meldungen',async t=>{
  const {add,read}=fixture(t)
  add(event('task_started',1)+event('agent_message',2,{text:'privat'.repeat(250000)})+tokens(3,5))
  const a=await read()
  assert.equal(a.sample.total,50)
  assert(!JSON.stringify(a).includes('privat'))
  const next=tokens(4,6)
  add(next.slice(0,-8))
  assert.deepEqual(await read(),a)
  add(next.slice(-8))
  assert.equal((await read()).sample.total,60)
  add(tokens(5,3))
  assert.equal((await read()).sample.total,60)
})
test('Fremde Datei, anderes Konto-Limit und fehlende Rücksetzzeit ablehnen',async t=>{
  const {id,home}=fixture(t)
  const path=join(home,'rollout-'+id+'.jsonl')
  writeFileSync(path,tokens(3,4))
  await assert.rejects(createUsage(home)(path,id))
  assert.deepEqual(limits({limit_id:'other',primary:{window_minutes:300,used_percent:20,resets_at:1234}}),[])
  assert.deepEqual(limits({limitId:'codex',primary:{windowDurationMins:300,usedPercent:20}}),[])
  assert.deepEqual(limits({limitId:'codex',primary:{windowDurationMins:300,usedPercent:20,resetsAt:1234}}),[{used:20,minutes:300,reset:1234000}])
})
