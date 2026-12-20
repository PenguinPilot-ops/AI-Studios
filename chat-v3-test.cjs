// Stand-alone browser integration test. The app-server and account belong to a
// fixture. No external chat, profile, history or paid model is opened.
const assert=require('node:assert/strict')
const {chromium}=require('playwright')
const {createHash}=require('node:crypto')
const {spawn}=require('node:child_process')
const {once}=require('node:events')
const fs=require('node:fs'),path=require('node:path')
const home=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'studio-chat-test-'))
const vault=path.join(home,'Workflow')
const cli=path.join(home,'fixture.mjs')
const setup=path.join(home,'install.mjs')
let browser,server
async function fake(){
 const fs=await import('node:fs'),path=await import('node:path')
 const file=path.join(path.dirname(process.argv[1]),'state')
 if(process.argv.includes('login'))return console.log('Logged in with ChatGPT')
 if(process.argv.includes('--help'))return console.log('--ignore-user-config --ephemeral')
 if(!process.argv.includes('app-server'))process.exit(2)
 const write=data=>console.log(JSON.stringify(data))
 const thread={id:'fixture',cwd:process.cwd(),name:'Nur Testdaten',model:'test',status:{type:'notLoaded'}}
 const user=text=>({type:'userMessage',content:[{type:'text',text}]})
 const answer=text=>({type:'agentMessage',phase:'final_answer',text,id:'a'})
 let started=false
 for await(const line of (await import('node:readline')).createInterface({input:process.stdin})){
   const {id,method,params:p}=JSON.parse(line)
   const result=value=>write({id,result:value})
   const settings=fs.existsSync(file)?fs.readFileSync(file,'utf8'):'ready'
   if(method==='initialize')result({})
   if(method==='thread/list')result({data:p.parentThreadId?[]:[thread,{...thread,id:'other',cwd:path.dirname(process.cwd())},{...thread,id:'child',parentThreadId:'fixture'}]})
   if(method==='thread/turns/list'){
     const items=p.itemsView==='notLoaded'?[]:[user('Nur ein Test'),user('# AGENTS.md instructions secret'),answer('Testantwort'),{type:'agentMessage',phase:'commentary',text:'secret'},{type:'reasoning',text:'secret'}]
     if(p.itemsView!=='notLoaded'&&settings==='sent')items.push(user('Testfrage'),answer('Auswahl speichern'))
     if(settings==='inplace'&&p.itemsView!=='notLoaded')items.push(answer('Aktualisiert'))
     result({data:[{id:settings==='inplace'?'ready':settings,status:settings==='busy'?'inProgress':settings==='open'?'interrupted':'completed',startedAt:1,completedAt:['busy','open'].includes(settings)?null:2,items,itemsView:p.itemsView}]})
   }
   if(method==='thread/resume'){
     if(p.threadId!=='fixture'||!p.excludeTurns||p.sandbox!=='read-only')process.exit(2)
     started=true;result({thread,model:'test',sandbox:{type:'readOnly'}})
   }
   if(method==='turn/start'){
     if(!started||p.sandboxPolicy.type!=='readOnly'||p.input[0].text!=='Testfrage')process.exit(3)
     const emit=(method,params)=>write({method,params:{threadId:'fixture',turnId:'turn',...params}})
     emit('item/started',{item:answer('')})
     result({turn:{id:'turn'}})
     emit('item/agentMessage/delta',{itemId:'a',delta:'secret',threadId:'other'})
     emit('item/agentMessage/delta',{itemId:'a',delta:'Auswahl'})
     if(settings==='stop')continue
     await new Promise(resolve=>setTimeout(resolve,300))
     emit('item/completed',{item:answer('Auswahl speichern')})
     fs.writeFileSync(file,'sent')
     emit('turn/completed',{turn:{id:'turn',status:'completed',items:[]}})
   }
   if(method==='turn/interrupt'){fs.writeFileSync(file,'stopped');result({})}
 }
}
async function test(){
 fs.mkdirSync(vault)
 fs.writeFileSync(cli,'await ('+fake.toString()+')()')
 fs.writeFileSync(setup,[
   'import cp from "node:child_process";import {syncBuiltinESMExports} from "node:module"',
   'for(const k of ["spawn","execFile"]){const orig=cp[k];cp[k]=(exe,args,...rest)=>{if(exe!==process.env.STUDIO_CODEX)throw Error("No real CLI");return orig(process.execPath,[exe,...args],...rest)}}',
   'syncBuiltinESMExports()'
 ].join('\n'))
 const key=createHash('sha256').update('fixture').digest('hex').slice(0,12)
 if(!process.env.TEST_SETUP)fs.writeFileSync(path.join(home,'live.json'),JSON.stringify({root:__dirname,key}))
 const state=key=>fs.writeFileSync(path.join(home,'state'),key)
 for(const name of ['AI Studios Alpha','AI Studios Beta','Bugs und Fixes']){
   fs.writeFileSync(path.join(vault,name+'.canvas'),JSON.stringify({nodes:[{id:'beispiel',type:'text',studioKind:'task',text:'- [ ] Beispiel',x:0,y:0,width:300,height:110}],edges:[]}))
 }
 const socket=require('node:net').createServer()
 socket.listen(0,'127.0.0.1');await once(socket,'listening')
 const port=socket.address().port
 await new Promise(resolve=>socket.close(resolve))
 const url='http://127.0.0.1:'+port
 server=spawn(process.execPath,['--import',require('node:url').pathToFileURL(setup).href,'server.mjs'],{windowsHide:true,cwd:__dirname,env:{...process.env,STUDIO_PORT:String(port),STUDIO_DATA:home,STUDIO_CODEX:cli,STUDIO_VAULT:vault}})
 await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('Serverstart')})])
 const post=(input,origin=url)=>fetch(url+'/api/project-chat',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(input)})
 assert.equal((await post({action:'list'},'https://example.org')).status,403)
 if(!process.env.TEST_SETUP)assert.equal((await post({action:'connect',key})).status,400)
 assert.equal((await post({action:'history',token:'fake'})).status,410)
 const pErr=[]
 browser=await chromium.launch(process.platform==='win32'?{channel:'msedge'}:{})
 const p=await browser.newPage({viewport:{width:1500,height:940}})
 p.setDefaultTimeout(7500)
 p.on('pageerror',e=>pErr.push(e.message))
 await p.goto(url+'/?tafel=bugs&karte=beispiel')
 const click=s=>p.locator(s).first().click()
 const wait=s=>p.waitForSelector(s)
 if(process.env.TEST_SETUP){
   const bind=(input,origin=url)=>fetch(url+'/api/setup',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(input)})
   assert.equal((await bind({action:'discover'},'https://example.org')).status,403)
   assert.equal((await bind({action:'connect',key})).status,409)
   await p.fill('#welcome [name=codex]','Nova')
   await p.fill('#welcome [name=herbert]','Pip')
   await click('#welcome .primary');await click('#discover');await wait('#choices select')
   assert.equal(await p.locator('#choices option').count(),1)
   await click('#choices input');await click('#welcome .primary');await wait('#welcome ol')
   await click('#welcome .primary');await click('#office');await click('#threadTab');await wait('#tcPrompt')
   assert.match(await p.innerText('#boss'),/Agent - Nova/)
   assert.match(await p.innerText('#assistant'),/Agent - Pip/)
   assert.equal((await bind({action:'connect',key,confirm:true})).status,409)
   await p.reload();await wait('#board .wf-check')
   assert(!await p.isVisible('#welcome'))
   assert.deepEqual(pErr,[])
   return console.log('Setup OK')
 }
 const tone=()=>p.locator('.wf-card').first().evaluate(n=>n.style.getPropertyValue('--tone'))
 await wait('#board .wf-check')
 assert.equal(await tone(),'#f05b6d')
 await click('.wf-check');await p.evaluate(()=>studioBoard.save());await p.reload();await wait('.wf-done')
 assert.equal(await tone(),'#50dc91')
 await click('.wf-check');assert.equal(await tone(),'#f05b6d')
 await p.selectOption('#boardSelect','beta');await wait('#boardSelect:enabled')
 await click('#office')
 await p.fill('#chPrompt','Separat')
 await click('#threadTab');await wait('#tcConnect:enabled')
 assert.equal(await p.locator('#tcList option').count(),1)
 assert.equal(await p.innerText('#tcLog'),'')
 state('open');await click('#tcConnect');await wait('#tcPrompt')
 await p.fill('#tcPrompt','Testfrage')
 assert(await p.isDisabled('#tcSend'))
 assert.doesNotMatch(await p.innerText('#tcLog'),/secret/)
 state('ready');await click('#tcRefresh');await wait('#tcSend:enabled')
 state('inplace');await p.locator('#tcLog').getByText('Aktualisiert',{exact:true}).waitFor({timeout:13500})
 await click('#tcSend')
 await p.getByText('Auswahl',{exact:true}).first().waitFor()
 await p.waitForFunction(()=>document.querySelector('#tcLog').textContent.includes('Auswahl speichern')&&document.querySelector('#tcLink').textContent==='Verlauf verbunden')
 assert.doesNotMatch(await p.innerText('#tcLog'),/secret/)
 assert.equal(await p.inputValue('#tcPrompt'),'')
 await p.fill('#tcPrompt','Ausrichten testen')
 await click('#tcOrder');await wait('#chDialog[open]');await click('#chBody .ch-save')
 await wait('#tcJobs .ch-add:not([hidden])')
 const graph=await fetch(url+'/api/graph?board=beta').then(r=>r.json())
 assert.equal(graph.nodes.at(-1).text,'- [ ] Ausrichten testen')
 assert.doesNotMatch(JSON.stringify(await fetch(url+'/api/state').then(r=>r.json())),/Auswahl speichern|Testfrage/)
 state('stop');await click('#tcRefresh');await wait('#tcPrompt:enabled')
 await p.fill('#tcPrompt','Testfrage')
 await click('#tcSend');await p.getByText('Auswahl',{exact:true}).first().waitFor();await click('#tcSend')
 await wait('#tcOff:enabled')
 assert.equal(await p.inputValue('#tcPrompt'),'Testfrage')
 await click('#tcOff');assert.equal(await p.innerText('#tcLog'),'')
 await click('#chatTab');assert.equal(await p.inputValue('#chPrompt'),'Separat')
 await click('#herbertTab');assert.equal(await p.inputValue('#hbText'),'')
 await p.fill('#hbText','Privater Entwurf');await click('#hbSettings summary')
 await p.fill('#hbUrl','https://chatgpt.com.example.org/c/0123456789');await click('#hbSave')
 assert.match(await p.innerText('#hbState'),/privaten/)
 await p.fill('#hbUrl','https://chatgpt.com/c/0123456789');await click('#hbSave')
 assert.match(await p.innerText('#hbOpen'),/Herbert/)
 assert.equal(fs.readFileSync(path.join(home,'state'),'utf8'),'stopped')
 assert.deepEqual(pErr,[])
 console.log('OK · Beta-Farben, Projektgrenze, Freigabe, Datenfilter, Antwort, Stopp, Aufgabe, Herbert und getrennte Entwürfe')
}
test().catch(error=>{console.error(error);process.exitCode=1}).finally(async()=>{
 if(browser)await browser.close()
 if(server&&server.exitCode===null){server.kill();await once(server,'exit')}
 fs.rmSync(home,{recursive:true,force:true,maxRetries:3})
})
