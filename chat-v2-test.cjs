// UI and dispatch integration. Only a temporary fake CLI is reachable.
const {chromium}=require('playwright')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {spawn}=require('node:child_process'),{once}=require('node:events')
const assert=require('node:assert/strict')
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'studio-v2-'))
const vault=path.join(temp,'Workflow')
const fake=path.join(temp,'isolated-fixture.mjs')
const cli=path.join(temp,'fake-cli.mjs')
const capture=process.argv.includes('--preview')
let child,browser
async function test(){
  // Inject the stand-in into this one test server, never the running studio.
  fs.writeFileSync(fake,[
    'import cp from "node:child_process";import {syncBuiltinESMExports} from "node:module";',
    'const spawn=cp.spawn,execFile=cp.execFile;',
    'cp.spawn=(exe,args,opts)=>{if(exe!==process.env.STUDIO_CODEX)throw Error("unexpected executable");return spawn(process.execPath,[exe,...args],opts)};',
    'cp.execFile=(exe,args,opts,cb)=>{if(exe!==process.env.STUDIO_CODEX)throw Error("unexpected probe");return execFile(process.execPath,[exe,...args],opts,cb)};',
    'syncBuiltinESMExports()'
  ].join('\n'))
  fs.writeFileSync(cli,[
    'import fs from "node:fs";import {join,dirname} from "node:path";import assert from "node:assert/strict";',
    'const args=process.argv.slice(2),get=k=>args[args.indexOf(k)+1];',
    'if(args.includes("--help")){console.log("--ignore-user-config --ephemeral --json --output-schema");process.exit(0)}',
    'if(args.includes("login")){console.log("Logged in with ChatGPT");process.exit(0)}',
    'let s="";process.stdin.setEncoding("utf8");for await(const line of process.stdin)s+=line;',
    'const file=get("--output-last-message"),schema=JSON.parse(fs.readFileSync(get("--output-schema")));',
    'assert(args.includes("--no-subagents")&&args.includes("--ignore-user-config"));',
    'if(get("--sandbox")==="read-only"){',
    'assert(schema.properties.answer);fs.writeFileSync(file,JSON.stringify({answer:"Das lässt sich über einen Farbfilter lösen. Dies ist eine Beispielantwort.",title:"Karten nach Farbe filtern",task:"Im Workflow einen Farbfilter einbauen. „Alle Farben“ zeigt wieder jede Karte."}));process.exit(0)}',
    'assert.equal(get("--sandbox"),"workspace-write");assert(args.includes("--json")&&schema.properties.status);',
    'assert(!s.includes("Private Frage")&&!s.includes("Beispielantwort"));',
    'const dir=dirname(process.argv[1]);fs.appendFileSync(join(dir,"invocations"),"1");',
    'console.log(JSON.stringify({type:"thread.started"}));',
    'const sleep=ms=>new Promise(r=>setTimeout(r,ms));',
    'for(let i=0;i<180&&!fs.existsSync(join(dir,"claim"));i++)await sleep(50);',
    'console.log(JSON.stringify({type:"turn.started"}));',
    'console.log(JSON.stringify({type:"item.started",item:{type:"command_execution",command:"INTERNAL_TEST_COMMAND"}}));',
    'for(let i=0;i<180&&!fs.existsSync(join(dir,"finish"));i++)await sleep(50);',
    'fs.writeFileSync(file,JSON.stringify({status:"done",result:"Teständerung geprüft."}));',
    'console.log(JSON.stringify({type:"turn.completed"}))'
  ].join('\n'))
  const server=require('node:net').createServer()
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const port=server.address().port
  await new Promise(resolve=>server.close(resolve))
  const url='http://127.0.0.1:'+port
  child=spawn(process.execPath,['--import',require('node:url').pathToFileURL(fake).href,'server.mjs','--dev'],{cwd:__dirname,env:{...process.env,STUDIO_PORT:String(port),STUDIO_DATA:temp,STUDIO_VAULT:vault,STUDIO_CODEX:cli},windowsHide:true})
  await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw Error('Start fehlgeschlagen')})])
  const jobs=async()=>(await fetch(url+'/api/jobs').then(r=>r.json())).jobs
  const graph=async()=>(await fetch(url+'/api/graph').then(r=>r.json())).nodes
  const post=async(input,origin=url)=>fetch(url+'/api/dispatch',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(input)})
  assert.equal((await post({action:'start'})).status,400)
  assert.equal((await post({},'https://example.org')).status,403)
  const errors=[]
  browser=await chromium.launch(process.platform==='win32'?{channel:'msedge'}:{})
  const p=await browser.newPage({viewport:{width:1440,height:940}})
  p.setDefaultTimeout(7500)
  p.on('pageerror',err=>errors.push(err.stack))
  await p.addInitScript(()=>{Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{if(window.deny)throw Error();window.clip=text}}})})
  const click=sel=>p.locator(sel).first().click()
  const wait=sel=>p.waitForSelector(sel,{state:'visible'})
  const ask=async()=>{
    await p.fill('#chPrompt','Private Frage')
    await click('#chSubmit')
    await p.waitForFunction(()=>!document.querySelector('#chPrompt').disabled&&!document.querySelector('#chPrompt').value)
    await p.locator('.ch-add').last().click()
    await wait('.ch-order')
    assert.equal(await p.inputValue('.ch-task-title'),'Karten nach Farbe filtern')
    assert.doesNotMatch(await p.inputValue('.ch-order textarea'),/Beispielantwort/)
  }
  await p.goto(url);await p.click('#welcome #skip')
  await wait('[data-do=sync][data-state=ok]')
  await p.waitForFunction(()=>document.querySelector('#chNote').textContent.includes('Codex-Konto'))
  await ask()
  if(capture)await p.locator('#chDialog').screenshot({path:'Exporte/Chat-V2-Dialog.png'})
  await click('.ch-save')
  await p.waitForSelector('#chDialog',{state:'hidden'})
  assert.equal((await graph()).length,1);assert.equal((await jobs()).length,0)
  await ask()
  await p.locator('.ch-person').last().click()
  await p.fill('.ch-order textarea','Bitte zeichne drei kleine Symbole.')
  await click('.ch-confirm .ch-primary')
  await p.waitForSelector('#chDialog',{state:'hidden'})
  assert.equal(await p.evaluate(()=>window.clip),'Karten nach Farbe filtern\nBitte zeichne drei kleine Symbole.')
  assert.equal((await jobs()).length,0)
  assert.equal((await graph())[1].studioRecipient,'herbert')
  assert.equal(fs.existsSync(path.join(temp,'invocations')),false)
  console.log('OK · Kurzfassung, Nur speichern und manuelle Herbert-Übergabe ohne KI-Auftrag')
  await ask()
  await p.locator('.ch-confirm .ch-primary').evaluate(b=>{b.click();b.click()})
  await p.waitForSelector('#chDialog',{state:'hidden'})
  await wait('.wf-owner[data-state=queued]')
  const first=(await jobs())[0]
  assert.equal(first.state,'queued');assert.equal(first.owner,undefined)
  const payload={confirm:true,action:'start',cardId:first.cardId,task:first.task,recipient:'codex'}
  assert.equal((await post({...payload,task:'Anderer Auftrag'})).status,409)
  assert.equal((await post(payload)).status,200)
  assert.equal((await jobs()).length,1)
  assert.equal(fs.readFileSync(path.join(temp,'invocations'),'utf8'),'1')
  fs.writeFileSync(path.join(temp,'claim'),'1')
  await wait('.wf-owner[data-state=working]')
  if(capture)await p.locator('.wf-card:has([data-state=working])').first().screenshot({path:'Exporte/Chat-V2-Testkarte.png'})
  fs.writeFileSync(path.join(temp,'finish'),'1')
  await wait('.wf-owner[data-state=done]')
  await click('.wf-owner[data-state=done]')
  await wait('.ch-result')
  assert.match(await p.innerText('.ch-result'),/Teständerung geprüft/)
  const state=await fetch(url+'/api/state').then(r=>r.json())
  assert.deepEqual(state.events.filter(e=>e.type!=='status').map(e=>e.type),['start','end'])
  assert.doesNotMatch(JSON.stringify(state),/INTERNAL_TEST_COMMAND|Private Frage|Beispielantwort/)
  await p.keyboard.press('Escape')
  console.log('OK · Echte HTTP-Übergabe an Testprozess, Bestätigung, Doppelklick, Abschluss und getrennte Daten')
  fs.unlinkSync(path.join(temp,'finish'))
  await ask()
  await click('.ch-confirm .ch-primary')
  await wait('.wf-owner[data-state=working]')
  await click('.wf-owner[data-state=working]')
  await p.getByText('Auftrag stoppen',{exact:true}).click()
  await wait('.wf-owner[data-state=stopped]')
  await p.keyboard.press('Escape')
  await p.reload()
  await wait('.wf-owner[data-state=stopped]')
  await wait('.wf-owner[data-state=done]')
  await p.setViewportSize({width:390,height:844})
  await click('#panelToggle')
  await p.waitForFunction(()=>document.querySelector('#chNote').textContent.includes('Codex-Konto'))
  await ask()
  await p.locator('.ch-person').last().click()
  assert.equal(await p.locator('#chDialog').evaluate(e=>e.scrollWidth<=e.clientWidth),true)
  await p.evaluate(()=>window.deny=true)
  await click('.ch-confirm .ch-primary')
  await wait('.ch-job textarea')
  assert.match(await p.inputValue('.ch-job textarea'),/Farbfilter/)
  assert.equal((await jobs()).length,2)
  assert.deepEqual(errors,[])
  console.log('OK · Stopp, Wiederöffnen, Mobilansicht, Kopieren bei blockierter Zwischenablage')
}
test().catch(error=>{console.error(error);process.exitCode=1}).finally(async()=>{
 if(browser)await browser.close()
 if(child&&child.exitCode===null){child.kill();await once(child,'exit')}
 fs.rmSync(temp,{recursive:true,force:true,maxRetries:3})
})