// node --test live-test.mjs — offline, no server, agent, or real Codex account needed.
import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,writeFileSync,readFileSync,existsSync,unlinkSync,rmdirSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import proc,{spawnSync} from 'node:child_process'
import {syncBuiltinESMExports} from 'node:module'
import {createHash} from 'node:crypto'
import {EventEmitter} from 'node:events'
import {PassThrough,Writable} from 'node:stream'
import {setImmediate as flush} from 'node:timers/promises'

const dir=mkdtempSync(join(process.cwd(),'.studio-signale-'))
const oldDir=process.env.STUDIO_DATA
const oldCLI=process.env.STUDIO_CODEX
process.env.STUDIO_DATA=dir
process.env.STUDIO_CODEX=join(dir,'no-cli')
const {record,read,log}=await import('./events.mjs')
assert.equal(log,join(dir,'events.jsonl'))
const session='internal-test-session', secret='RAW_PRIVATE_DATA'
const hash=s=>createHash('sha256').update(s).digest('hex').slice(0,12)
const write=(name,body)=>writeFileSync(join(dir,name),JSON.stringify(body))
write('floors.json',[{key:hash(session),id:'codex'}])
after(()=>{
  if(oldDir===undefined)delete process.env.STUDIO_DATA
  else process.env.STUDIO_DATA=oldDir
  if(oldCLI===undefined)delete process.env.STUDIO_CODEX
  else process.env.STUDIO_CODEX=oldCLI
  for(const name of ['events.jsonl','floors.json','live.json']){
    const file=join(dir,name)
    if(existsSync(file))unlinkSync(file)
  }
  rmdirSync(dir)
})

function run(name,body,ok=true){
  const file=fileURLToPath(new URL(name,import.meta.url))
  const result=spawnSync(process.execPath,[file],{
    cwd:dir,env:{...process.env,STUDIO_DATA:dir,CODEX_THREAD_ID:session,STUDIO_CODEX:join(dir,'no-cli')},encoding:'utf8',timeout:8000,
    input:typeof body==='string'?body:JSON.stringify(body),windowsHide:true
  })
  assert.ifError(result.error)
  assert.equal(result.status,ok?0:1)
  assert(![result.stdout,result.stderr].some(text=>text.includes(secret)))
  if(!ok)assert(result.stderr.trim().length>0)
  if(name==='codex-hook.mjs')assert.equal(result.stdout+result.stderr,'')
}
function hook(event,extra={}){
  const n=read().length
  run('codex-hook.mjs',{hook_event_name:event,session_id:session,turn_id:'turn-private',
    cwd:secret,prompt:secret,last_assistant_message:secret,tool_input:{command:secret},
    tool_response:secret,transcript_path:secret,...extra})
  const rows=read()
  assert.equal(rows.length,n+1)
  const e=rows.at(-1)
  assert.equal(e.source,'hook')
  assert.match(e.run,/^[0-9a-f]{16}$/)
  assert(Number.isFinite(Date.parse(e.at)))
  return e
}

test('Sitzung, zwei Agentenplätze, wiederholte Meldung, Stopp und Datenschutz',()=>{
  const root=hook('UserPromptSubmit')
  assert.equal(root.id,'codex')
  assert.equal(root.type,'start')
  const a=hook('SubagentStart',{agent_id:'first-private'})
  const b=hook('SubagentStart',{agent_id:'second-private'})
  assert.equal(a.parent,root.id)
  assert.equal(b.parent,root.id)
  assert.notEqual(a.id,b.id)
  assert.equal(hook('SubagentStart',{agent_id:'first-private'}).id,a.id)
  const stopped=hook('SubagentStop',{agent_id:'first-private'})
  assert.equal(stopped.id,a.id)
  assert.equal(stopped.type,'end')
  assert.equal(stopped.state,'stopped')
  assert.equal(stopped.run,a.run)
  assert.equal(read().findLast(e=>e.id===b.id).state,'working')
  const tool=hook('PreToolUse',{tool_name:'apply_patch'})
  assert.equal(tool.task,'Datei bearbeiten')
  assert.equal(hook('PermissionRequest').state,'waiting')
  assert.equal(hook('PostToolUse').id,root.id)
  assert.equal(hook('SubagentStop',{agent_id:'second-private'}).id,b.id)
  const end=hook('Stop')
  assert.equal(end.run,root.run)
  assert.equal(end.type,'end')
  assert.equal(end.state,'stopped')
  assert.notEqual(hook('Interrupt',{turn_id:'other-turn'}).run,root.run)
  const n=read().length
  for(const input of ['{',{}, {session_id:session,hook_event_name:'Unknown'}])run('codex-hook.mjs',input)
  assert.equal(read().length,n)
  assert.doesNotMatch(readFileSync(log,'utf8'),/RAW_PRIVATE_DATA|internal-test-session|turn-private|first-private|second-private/)
})

test('Manuelle Momentaufnahme und lokale CLI-Meldung sind von Hooks unterscheidbar',()=>{
  const snap=record({id:'herbert',type:'snapshot',state:'working',task:'Entwurf',prompt:secret},'manual')
  assert.equal(snap.source,'manual')
  assert.equal(snap.type,'snapshot')
  run('melden.mjs',{id:'pruefung',parent:'codex',type:'status',state:'working',
    task:'Büro prüfen',source:'hook',at:'1990-01-01',prompt:secret})
  const local=read().at(-1)
  assert.equal(local.source,'local')
  assert.equal(local.parent,'codex')
  assert.equal(local.task,'Büro prüfen')
  assert.notEqual(local.at,'1990-01-01')
  assert(!readFileSync(log,'utf8').includes(secret))
})

test('Ungültige Eingaben werden ohne Rohtext abgewiesen, das Protokoll bleibt unverändert',()=>{
  const n=read().length
  const base={id:'codex',type:'status',state:'working',task:'Prüfen'}
  for(const fields of [{state:'done'},{id:'../test'},{task:' '},{task:'a\nb'},
    {task:'https://example.invalid'},{note:'@'+secret},{type:'end'},{task:'x '.repeat(45)}]){
    assert.throws(()=>record({...base,...fields}))
  }
  run('melden.mjs','{',false)
  run('melden.mjs',{...base,task:'Passwort '+secret},false)
  assert.equal(read().length,n)
})

test('Prompt-Tafel veröffentlicht nur freigegebene Felder und erkennt Wiederholungen',()=>{
  const n=read().length
  const brief={task:'Neue Ansicht',note:'Ordne die Schreibtische in Reihen an.',prompt:secret,source:'hook'}
  run('dev-prompt.mjs',brief)
  run('dev-prompt.mjs',brief)
  run('dev-prompt.mjs',{...brief,note:'Bearer '+secret},false)
  run('dev-prompt.mjs','{',false)
  assert.equal(read().length,n+1)
  const e=read().at(-1)
  assert.equal(e.type,'prompt')
  assert.equal(e.source,'dev-prompt')
  assert.equal(e.note,brief.note)
  assert(!readFileSync(log,'utf8').includes(secret))
})

test('Beschädigte Statuskonfiguration lässt das Büro startbar',async ()=>{
  const {monitor}=await import('./codex-live.mjs')
  const path=join(dir,'live.json')
  writeFileSync(path,'{')
  try{
    assert(['error','off'].includes(monitor()().link))
  }finally{unlinkSync(path)}
})

test('Zuordnung nimmt nur Hooks von Hauptchat und Projekt an',()=>{
  run('verbinden.mjs','')
  const file=join(dir,'live.json')
  try{
    assert.deepEqual(JSON.parse(readFileSync(file)),{key:hash(session),root:dir})
    const n=read().length
    const input={hook_event_name:'SubagentStart',agent_id:'test-private',session_id:session,cwd:dir}
    for(const entry of [{session_id:secret},{cwd:join(dir,'fremd')},{cwd:null},{agent_id:{}},{agent_id:session}]){
      run('codex-hook.mjs',{...input,...entry})
    }
    assert.equal(read().length,n)
    const e=hook('SubagentStart',{agent_id:'test-private',cwd:dir})
    assert.equal(e.parent,'codex')
    assert.equal(e.id,'s-'+hash('test-private'))
    assert.doesNotMatch(readFileSync(log,'utf8'),/RAW_PRIVATE_DATA|test-private|studio-signale-/)
    write('live.json',{key:hash('another'),root:dir})
    run('verbinden.mjs','',false)
    assert.equal(JSON.parse(readFileSync(file)).key,hash('another'))
  }finally{unlinkSync(file)}
})

test('Monitor prüft die Sitzung ohne Chatbeiträge und vergisst veraltete Turn-Daten',async t=>{
  // Substitute a stdio fixture before importing the monitor. No real process is started.
  let now=Date.now(), turn={itemsView:'notLoaded',startedAt:1700000000,completedAt:null,status:'interrupted'}
  const calls=[]
  const fake=new EventEmitter()
  fake.stdout=new PassThrough()
  fake.kill=()=>{fake.exitCode=0;fake.stdout.end()}
  fake.stdin=new Writable({write(chunk,_,done){
    const {id,method,params}=JSON.parse(chunk.toString())
    calls.push({method,params})
    const result=method==='thread/list'
      ?{data:[{id:session,cwd:process.cwd(),preview:secret,status:{type:'notLoaded'},updatedAt:1700000001}]}
      :method==='thread/turns/list'?{data:turn?[turn]:[]}:{}
    if(id)fake.stdout.write(JSON.stringify({id,result})+'\n')
    done()
  }})
  t.mock.method(proc,'spawn',()=>fake)
  t.mock.method(Date,'now',()=>now)
  syncBuiltinESMExports()
  try{
    const {monitor}=await import('./codex-live.mjs')
    assert.equal(monitor()().link,'off')
    write('live.json',{key:hash(session)})
    const check=monitor()
    check();await flush()
    const first=check()
    assert.equal(first.link,'connected')
    assert.equal(first.updated,1700000001000)
    assert.equal(first.begin,1700000000000)
    assert.equal(first.end,null)
    assert(!first.running&&!first.finished)
    assert(!JSON.stringify(first).includes(secret))
    turn={...turn,status:'inProgress'}
    now+=20000;check();await flush()
    assert.equal(check().running,true)
    turn=null
    now+=20000;check();await flush()
    assert(!check().running&&!check().begin&&!check().end&&!check().finished,
      'Leere Antworten dürfen keinen alten Arbeitsstatus verlängern')
    turn={itemsView:'notLoaded',startedAt:1700000000,status:'completed',completedAt:1700000002}
    now+=20000;check();await flush()
    assert.equal(check().end,1700000002000)
    assert.equal(check().finished,'completed')
    assert(calls.every(c=>['initialize','initialized','thread/list','thread/turns/list'].includes(c.method)))
    assert(calls.filter(c=>c.method==='thread/turns/list').every(c=>c.params.itemsView==='notLoaded'&&c.params.limit===1))
    fake.emit('exit',0)
    assert.notEqual(check().link,'connected')
    check.close()
  }finally{
    fake.kill()
    unlinkSync(join(dir,'live.json'))
    t.mock.restoreAll()
    syncBuiltinESMExports()
  }
})

test('Nur direkte Projektmitarbeiter erscheinen, Zuordnung und Abruf bleiben getrennt',async t=>{
  const root=process.cwd(),a='first-private',b='second-private',calls=[]
  const old=process.env.CODEX_THREAD_ID
  const original=readFileSync(log,'utf8')
  const aliases=join(dir,'agenten',hash(session)+'-'+hash(root))
  const base={name:secret,preview:secret,path:secret,cwd:root,updatedAt:1700000003,status:{type:'notLoaded'}}
  const employee={...base,parentThreadId:session,agentNickname:secret,agentRole:secret}
  let now=Date.now(),offline=false
  process.env.CODEX_THREAD_ID=a
  write('live.json',{key:hash(session),root})
  const fixture=()=>{
    const cp=new EventEmitter()
    cp.stdout=new PassThrough()
    cp.stdin=new Writable({write(chunk,_,done){
      const {id,method,params}=JSON.parse(chunk.toString())
      calls.push({method,params})
      let result={}
      if(method==='thread/list'){
        result={data:[{...base,id:session}]}
        if(params.parentThreadId)result=offline?null:{nextCursor:secret,data:[
          {...employee,id:a},
          {...employee,id:b},
          {...employee,id:'foreign',parentThreadId:secret},
          {...employee,id:'other',cwd:join(root,'other')}
        ]}
      }else if(method==='thread/turns/list'){
        const info={startedAt:1700000000,status:'interrupted',itemsView:'notLoaded',error:secret}
        if(params.threadId===a)Object.assign(info,{status:'completed',completedAt:1700000001})
        if(params.threadId===b)Object.assign(info,{itemsView:'full',items:[secret],status:'inProgress'})
        result={data:[info]}
      }
      if(id)cp.stdout.write(JSON.stringify({id,result,error:result?null:secret})+'\n')
      done()
    }})
    return cp
  }
  t.mock.method(proc,'spawn',fixture)
  t.mock.method(Date,'now',()=>now)
  syncBuiltinESMExports()
  let check
  try{
    const {monitor}=await import('./codex-live.mjs')
    const {assign,studioEvents}=await import('./codex-agenten.mjs')
    assert.equal(await assign('herbert'),false)
    assert.equal(await assign('einplatz'),true)
    assert.equal(await assign('einplatz'),true)
    assert.equal(await assign('zweiter'),false)
    process.env.CODEX_THREAD_ID='foreign'
    assert.equal(await assign('fremd'),false)
    process.env.CODEX_THREAD_ID=b
    assert.equal(await assign('einplatz'),false)
    assert.deepEqual(JSON.parse(readFileSync(join(aliases,hash(a)+'.json'))),{id:'einplatz'})
    assert.equal(studioEvents(read()).find(e=>e.id==='einplatz').parent,'codex')
    assert.equal(studioEvents([{source:'local',parent:'codex',id:'s-'+hash(a)}])[0].id,'s-'+hash(a))
    check=monitor()
    check();await flush()
    const first=check()
    assert.equal(first.agentLink,'connected')
    assert.equal(first.agentsMore,true)
    assert.deepEqual(first.agents.map(e=>e.id),['einplatz','s-'+hash(b)])
    assert.equal(first.agents[0].end,1700000001000)
    assert.equal(first.agents[0].finished,'completed')
    assert.equal(first.agents[1].begin,null)
    assert.equal(first.agents[1].running,false)
    assert.equal(first.end,null)
    assert.doesNotMatch(JSON.stringify(first),/RAW_PRIVATE_DATA|first-private|second-private|internal-test-session|cwd|path|threadId/)
    offline=true
    now+=20000;check();await flush()
    assert.equal(check().link,'connected')
    assert.equal(check().agentLink,'error')
    assert.deepEqual(check().agents,[])
    assert.equal(readFileSync(log,'utf8'),original)
    const lists=calls.filter(c=>c.method==='thread/list')
    assert(lists.every(c=>c.params.currentAccountOnly&&c.params.useStateDbOnly&&c.params.cwd===root))
    assert(lists.some(c=>c.params.parentThreadId===session&&c.params.includedThreadIds?.[0]===a))
    assert(calls.filter(c=>c.method==='thread/turns/list').every(c=>c.params.itemsView==='notLoaded'&&
      [session,a,b].includes(c.params.threadId)))
    now+=85000
    assert.equal(check().link,'starting')
    await flush()
  }finally{
    check?.close()
    t.mock.restoreAll()
    syncBuiltinESMExports()
    if(old===undefined)delete process.env.CODEX_THREAD_ID
    else process.env.CODEX_THREAD_ID=old
    if(existsSync(aliases)){
      unlinkSync(join(aliases,hash(a)+'.json'))
      rmdirSync(aliases)
      rmdirSync(join(dir,'agenten'))
    }
  }
})

test('Weitere Seiten, offener Start und Ende ohne Änderung der Listenzeit',async t=>{
  const root=process.cwd(),a='another-private',b='open-private',calls=[]
  const original=readFileSync(log,'utf8')
  const old=process.env.CODEX_THREAD_ID
  delete process.env.CODEX_THREAD_ID
  let now=Date.now(),stage=0
  const base={cwd:root,preview:secret,updatedAt:1700000005,status:{type:'notLoaded'}}
  const agent=id=>({...base,id,parentThreadId:session})
  const first=Array.from({length:24},(_,i)=>agent('earlier-'+i))
  const cp=new EventEmitter()
  cp.stdout=new PassThrough()
  cp.stdin=new Writable({write(chunk,_,done){
    const {id,method,params:p}=JSON.parse(chunk.toString())
    calls.push({stage,method,p})
    let result={}
    if(method==='thread/list'){
      if(!p.parentThreadId){
        result=p.cursor||p.includedThreadIds?{data:[{...base,id:session}]}:
          {data:[{...base,id:'different'}],nextCursor:'main-next'}
      }else if(!p.cursor)result={data:first,nextCursor:'team-next'}
      else if(stage===4)result=null
      else result={data:[first[0],agent(a),agent(b),{...agent('foreign'),cwd:join(root,'other')}]}
    }else if(method==='thread/turns/list'){
      const info={itemsView:'notLoaded',startedAt:1700000000,completedAt:1700000003,status:'completed',error:secret}
      if(p.threadId===a&&stage<3)Object.assign(info,{status:stage===1?'interrupted':'inProgress',completedAt:null})
      if(p.threadId===b)Object.assign(info,{status:'inProgress',startedAt:null,completedAt:null})
      result={data:p.threadId===a&&stage===0?[]:[info]}
    }
    if(id)cp.stdout.write(JSON.stringify({id,result})+'\n')
    done()
  }})
  t.mock.method(proc,'spawn',()=>cp)
  t.mock.method(Date,'now',()=>now)
  syncBuiltinESMExports()
  write('live.json',{key:hash(session),root})
  let check
  try{
    const {monitor}=await import('./codex-live.mjs')
    check=monitor()
    const next=async n=>{
      stage=n;now+=5000;check();await flush()
      const snapshot=check()
      assert.equal(snapshot.agentLink,'connected')
      assert.equal(snapshot.agents.length,n===4?24:26)
      assert.equal(snapshot.agentsMore,n===4)
      assert.doesNotMatch(JSON.stringify(snapshot),/another-private|open-private|RAW_PRIVATE_DATA|team-next|main-next/)
      assert(snapshot.agents.every(a=>a.parent==='codex'))
      assert(!snapshot.agents.find(e=>e.id==='s-'+hash(b))?.running)
      return snapshot.agents.find(e=>e.id==='s-'+hash(a))
    }
    assert.equal((await next(0)).begin,null)
    const pending=await next(1)
    assert.equal(pending.begin,1700000000000)
    assert.equal(pending.running,false)
    assert.equal(pending.finished,null)
    assert.equal((await next(2)).running,true)
    const ended=await next(3)
    assert.equal(ended.running,false)
    assert.equal(ended.finished,'completed')
    assert.equal(ended.end,1700000003000)
    assert.equal(await next(4),undefined)
    assert.equal((await next(5)).finished,'completed')
    assert(!calls.some(c=>c.method==='thread/turns/list'&&c.p.threadId==='foreign'))
    assert(!calls.some(c=>c.method==='thread/turns/list'&&c.stage===1&&c.p.threadId==='earlier-0'))
    assert(calls.filter(c=>c.method==='thread/list'&&c.p.cursor==='team-next')
      .every(c=>c.p.parentThreadId===session&&c.p.currentAccountOnly&&c.p.cwd===root))
    assert.equal(readFileSync(log,'utf8'),original)
  }finally{
    check?.close()
    cp.exitCode=0;cp.stdout.end()
    t.mock.restoreAll()
    syncBuiltinESMExports()
    if(old!==undefined)process.env.CODEX_THREAD_ID=old
    unlinkSync(join(dir,'live.json'))
  }
})
