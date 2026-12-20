import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import fs from 'node:fs'
import {spawn,spawnSync} from 'node:child_process'
import {once} from 'node:events'
import net from 'node:net'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('.',import.meta.url))
const tmp=fs.mkdtempSync(join(tmpdir(),'studio-integration-'))
process.env.STUDIO_DATA=tmp
delete process.env.STUDIO_VAULT
const {setup,getGraph,putGraph,canvas,id,readAsset}=await import('./graph.mjs')
const {jobs}=await import('./jobs.mjs')
const {record}=await import('./events.mjs')
setup()
const textCard=()=>({id:id(),x:0,y:-800000,width:210,height:140,type:'text',text:'sketch',futureMetadata:{v:1}})
after(()=>fs.rmSync(tmp,{recursive:true,force:true}))

test('Externe Canvas-Änderung, eigene Sicherung, Konfliktschutz, Metadaten und Bildgrenzen',()=>{
  let doc=getGraph()
  doc.nodes.push(textCard())
  const saved=putGraph(doc)
  assert.equal(getGraph(saved.rev),null)
  assert.throws(()=>putGraph(doc),{status:409})
  const file=JSON.parse(fs.readFileSync(canvas,'utf8'))
  file.nodes[0].text='Extern'
  fs.writeFileSync(canvas,JSON.stringify(file))
  assert.throws(()=>putGraph(saved),{status:409})
  assert.equal(getGraph().nodes[0].text,'Extern')
  assert.deepEqual(getGraph().nodes[0].futureMetadata,{v:1})
  assert.throws(()=>putGraph({...getGraph(),edges:[{id:id(),fromNode:'missing',toNode:'bad'}]}))
  assert.throws(()=>putGraph({...getGraph(),nodes:[{...textCard(),type:'file',file:'../data/live.json'}]}))
  assert.throws(()=>readAsset('privat.png'))
  assert.ok(fs.readdirSync(join(tmp,'sicherungen')).length>0)
})

test('Zeichnung wird sichere lokale SVG-Referenz',()=>{
  let doc=getGraph()
  doc.nodes.push({...textCard(),type:'file',studioStroke:{points:[[0,1],[20,15]],color:'#bb99ee',width:4}})
  const saved=putGraph(doc)
  const n=saved.nodes.at(-1)
  assert.match(n.file,/^Bilder\/[a-f0-9]+\.svg$/)
  assert.match(readAsset(n.file).buf.toString(),/polyline/)
  n.studioStroke.color='" onload="bad'
  assert.throws(()=>putGraph(saved))
})

test('Team-Auftrag lässt sich nur einmal übernehmen und nur vom Inhaber beenden',()=>{
  const {job}=jobs({action:'create',role:'Layout',task:'Buttons prüfen'})
  const take={action:'claim',id:job.id,owner:'layout'}
  jobs(take)
  assert.throws(()=>jobs(take),{status:409})
  assert.throws(()=>jobs({...take,action:'done',owner:'falsch',result:'falsch'}),{status:409})
  assert.equal(jobs({...take,action:'done',result:'Geprüft'}).job.state,'done')
})
function rpc(requests,write=true){
  const init={method:'initialize',params:{protocolVersion:'2025-11-25',clientInfo:{name:'test',version:'1'},capabilities:{}}}
  const input=[init,{method:'notifications/initialized'},...requests].map((r,i)=>JSON.stringify({jsonrpc:'2.0',id:i===1?undefined:i,...r})).join('\n')+'\n'
  const child=spawnSync(process.execPath,['mcp.mjs',...(write?['--write']:[])],{input,cwd:root,encoding:'utf8',timeout:8000})
  assert.equal(child.status,0,child.stderr)
  const rows=child.stdout.trim().split('\n').map(l=>JSON.parse(l))
  assert.equal(rows[0].result.serverInfo.name,'ai-studios')
  return rows.slice(1)
}
const call=(name,args={})=>({method:'tools/call',params:{name,arguments:args}})
test('MCP über echte stdio-Verbindung, Lesemodus, Bearbeitung, Konflikte, Bild und Live-Status',()=>{
  const [list,blocked]=rpc([{method:'tools/list'},call('canvas_card',{text:'Nein'})],false)
  assert.ok(list.result.tools.every(t=>t.annotations.readOnlyHint))
  assert.equal(blocked.error.code,-32602)
  const rev=getGraph().rev
  const [row,changed,conflict,signal]=rpc([call('canvas_read'),call('canvas_card',{text:'MCP Aufgabe',rev,kind:'task'}),call('canvas_card',{text:'alt',rev}),call('studio_signal',{id:'layout',type:'status',state:'thinking',task:'Layout prüfen'})])
  assert.equal(JSON.parse(row.result.content[0].text).rev,rev)
  assert.ok(JSON.parse(changed.result.content[0].text).rev!==rev)
  assert.ok(conflict.result.isError)
  assert.equal(JSON.parse(signal.result.content[0].text).source,'mcp')
  const g=getGraph()
  assert.equal(g.nodes.at(-1).text,'- [ ] MCP Aufgabe')
  const data=fs.readFileSync(join(root,'web/Monstera.png')).toString('base64')
  const [pic]=rpc([call('canvas_attach',{x:0,y:20,rev:g.rev,data})])
  const picId=JSON.parse(pic.result.content[0].text).id
  const [result,edge]=rpc([call('canvas_image',{id:picId}),call('canvas_link',{rev:getGraph().rev,fromNode:picId,toNode:g.nodes[0].id})])
  assert.equal(result.result.content[0].data,data)
  assert.ok(!edge.result.isError)
  assert.equal(getGraph().edges.at(-1).fromNode,picId)
})
test('Echter HTTP-Server, Zugriffsschutz, Feed, Bild, Debug aus, fremde Daten abgewiesen',async t=>{
  const reserve=net.createServer().listen(0,'127.0.0.1')
  await once(reserve,'listening')
  const port=reserve.address().port
  reserve.close()
  const origin='http://127.0.0.1:'+port
  const server=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,STUDIO_PORT:String(port)},windowsHide:true})
  t.after(()=>server.kill())
  await once(server.stdout,'data',{signal:AbortSignal.timeout(6000)})
  const get=(p,opts)=>fetch(origin+p,opts)
  for(const path of ['/data/events.jsonl','/debug.js','/api/files/privat.png','/graph.mjs','/.codex/hooks.json'])assert.equal((await get(path)).status,404)
  const doc=await (await get('/api/graph')).json()
  assert.equal((await get('/api/files/'+doc.nodes.at(-1).file)).status,200)
  const opts={method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(doc)}
  assert.equal((await get('/api/graph',{...opts,headers:{origin:'https://example.com'}})).status,403)
  assert.equal((await get('/api/graph',opts)).status,200)
  assert.equal((await get('/api/graph?since='+doc.rev)).status,204)
  const controller=new AbortController()
  const stream=await get('/api/live',{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(4000)])})
  const reader=stream.body.getReader()
  await reader.read()
  record({id:'codex',type:'status',state:'working',task:'Test'})
  assert.match(new TextDecoder().decode((await reader.read()).value),/changed/)
  controller.abort()
  assert.equal((await (await get('/api/state')).json()).events.at(-1).task,'Test')
})

test('Projektchat startet nur bestätigte Karten und behandelt Fehler, Rückfragen und Neustart getrennt',async()=>{
  const {createDispatcher}=await import('./auftraege.mjs')
  const {dispatchJob}=await import('./jobs.mjs')
  const ready=async()=>({ready:true})
  const request=()=>{
    const graph=getGraph(),task='Darstellung prüfen',cardId=id()
    graph.nodes.push({...textCard(),id:cardId,studioKind:'task',studioRecipient:'codex',text:'- [ ] '+task})
    putGraph(graph)
    return {action:'start',confirm:true,recipient:'codex',cardId,task}
  }
  const a=request(),b=request(),c=request()
  let runs=0
  const runner=createDispatcher({ready,execute:async({accept})=>{
    ++runs
    if(runs===1)throw Error('Kein Auftrag angenommen')
    accept()
    return {status:'blocked',result:'Welcher Bereich ist gemeint?'}
  }})
  await assert.rejects(runner.send({...a,confirm:false}),{status:400})
  await assert.rejects(runner.send({...a,recipient:'herbert'}),{status:400})
  await assert.rejects(runner.send({...a,task:'Anderer Text'}),{status:409})
  assert.equal(runs,0)
  await runner.send(a)
  assert.equal(jobs().jobs.at(-1).state,'failed')
  assert.equal(jobs().jobs.at(-1).owner,undefined)
  await runner.send(b)
  assert.equal(jobs().jobs.at(-1).state,'blocked')
  const {job}=dispatchJob({...c,state:'queued'})
  assert.throws(()=>jobs({action:'claim',owner:'codex',id:job.id}),{status:409})
  runner.recover()
  assert.equal((await runner.send(c)).job.state,'unknown')
  assert.equal(runs,2)
})
