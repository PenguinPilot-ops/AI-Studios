// Isolated fixture. This test never opens the working vault or the local app.
import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,symlinkSync,linkSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createRequire} from 'node:module'
import {createServer} from 'node:http'
import {once} from 'node:events'
const temp=mkdtempSync(join(tmpdir(),'ai-studios-media-'))
const original={...process.env}
process.env.STUDIO_DATA=temp
process.env.STUDIO_VAULT=join(temp,'Workflow')
const {studioMedia}=await import('./media.mjs')
const {setup,vault,getGraph,putGraph}=await import('./graph.mjs')
setup()
assert.equal(vault,join(temp,'Workflow'))
after(()=>{
  for(const key of ['STUDIO_DATA','STUDIO_VAULT']){
    if(key in original)process.env[key]=original[key]
    else delete process.env[key]
  }
  rmSync(temp,{recursive:true,force:true,maxRetries:3})
})
const note='# Titel\nBeispiel\n```\n## Kein Abschnitt\n```\n## Zweiter Abschnitt\nText ^eintrag'
const pdf=Buffer.from('%PDF-1.6\n%%EOF')
const wav=Buffer.from('RIFF... WAVE')
writeFileSync(join(vault,'Notiz.md'),note)
writeFileSync(join(vault,'Liste.base'),'views:\n  - type: table\n    name: Planung\n  - type: cards\n    name: Zeichnungen')
writeFileSync(join(vault,'Auszug.pdf'),pdf)
mkdirSync(join(vault,'Ordner'))
writeFileSync(join(vault,'Ordner','Entwurf.md'),'## Inhalt')
function api(payload,upload){
  const params=new URLSearchParams()
  if(upload)params.set('upload',upload)
  let value
  const res={writeHead(status){assert.equal(status,200)},end(v){value=Buffer.isBuffer(v)?v:JSON.parse(v)}}
  const headers={'content-type':upload?'application/octet-stream':'application/json'}
  studioMedia({headers,method:'POST'},res,params,upload?Buffer.from(payload):Buffer.from(JSON.stringify(payload)))
  return value
}

test('Workflow · Quellen, Abschnitte, Bases und Notizen',()=>{
  assert.ok(api({action:'browse'}).items.some(n=>n.kind==='folder'&&n.file==='Ordner'))
  assert.equal(api({action:'browse',folder:'Ordner'}).items.length,1)
  assert.deepEqual(api({action:'inspect',file:'Notiz.md'}).sections,['#Titel','#Zweiter Abschnitt','#^eintrag'])
  assert.deepEqual(api({action:'inspect',file:'Liste.base'}).sections,['#Planung','#Zeichnungen'])
  const doc=api({action:'convert',name:'Meine Idee',text:'Mehrfachauswahl'})
  assert.equal(doc.file,'Notizen/Meine Idee.md')
  assert.throws(()=>api({action:'convert',name:'Meine Idee',text:'Nicht überschreiben'}),{status:409})
  assert.equal(readFileSync(join(vault,doc.file),'utf8'),'Mehrfachauswahl')
})
test('Workflow · Dateien speichern, zuordnen und abrufen',()=>{
  const file=api(pdf,'Beispiel.pdf').file
  assert.equal(file,'Medien/Beispiel.pdf')
  assert.deepEqual(api({action:'read',file}),pdf)
  assert.deepEqual(api({action:'read',file:api(wav,'Beispiel.wav').file}),wav)
  const graph=getGraph()
  graph.nodes.push({id:'Beispiel',type:'file',x:0,y:0,width:300,height:180,file:'Notiz.md',subpath:'#Titel'})
  putGraph(graph)
  assert.equal(getGraph().nodes[0].subpath,'#Titel')
})
test('Workflow · Kein Fremdzugriff, Überschreiben oder unbekanntes Format',()=>{
  mkdirSync(join(vault,'.obsidian'))
  writeFileSync(join(vault,'.obsidian','intern.md'),'Unzulässig')
  writeFileSync(join(temp,'extern.md'),'Unzulässig')
  symlinkSync(temp,join(vault,'Grenze'),process.platform==='win32'?'junction':'dir')
  linkSync(join(temp,'extern.md'),join(vault,'Kopie.md'))
  for(const file of ['../extern.md','C:/test.md','Ordner/../../extern.md','.obsidian/intern.md','Kopie.md','Grenze/extern.md','NUL.md']){
    assert.throws(()=>api({action:'inspect',file}),{status:403})
  }
  assert.ok(!api({action:'browse'}).items.some(n=>/Grenze|obsidian|Kopie/.test(n.file)))
  for(const bad of ['../a.md','x/y.md','x\\y.md','a:b.md','nul.md'])assert.throws(()=>api('x',bad))
  for(const bad of ['x.pdf','x.png','x.svg','x.mp3','x.wav','x.cmd','x.html'])assert.throws(()=>api('x',bad),{status:415})
  assert.throws(()=>api(Buffer.alloc(1024*600),'x.md'),{status:413})
  assert.throws(()=>api({action:'read',file:'Notiz.md'}),{status:415})
})

const require=createRequire(import.meta.url)
let chromium
try{({chromium}=require('playwright'))}catch{}
test('Workflow · Medienauswahl im Browser, Übernahme, Link und Umwandlung',{skip:!chromium},async t=>{
  const server=createServer(async(req,res)=>{
    const url=new URL(req.url,'http://127.0.0.1')
    if(req.url==='/'){
      res.setHeader('content-type','text/html; charset=utf-8')
      return res.end('<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="media.css"><script src="media.js"></script><div id="card"></div>')
    }
    if(['media.js','media.css'].includes(req.url.slice(1))){
      res.setHeader('content-type',req.url.endsWith('.js')?'text/javascript':'text/css')
      return res.end(readFileSync(new URL('./web'+req.url,import.meta.url)))
    }
    if(url.pathname!=='/api/media'||req.method!=='POST'){res.writeHead(404);return res.end()}
    const body=[]
    for await(const chunk of req)body.push(chunk)
    try {studioMedia(req,res,url.searchParams,Buffer.concat(body))}
    catch(e){res.writeHead(e.status||400);res.end(JSON.stringify({error:e.message}))}
  })
  server.listen(0,'127.0.0.1');await once(server,'listening')
  t.after(()=>server.close())
  const browser=await chromium.launch(process.platform==='win32'?{channel:'msedge'}:{})
  t.after(()=>browser.close())
  const p=await browser.newPage({viewport:{width:390,height:845}})
  p.setDefaultTimeout(4500)
  const errors=[];p.on('pageerror',e=>errors.push(e.message))
  await p.goto('http://127.0.0.1:'+server.address().port)
  const open=(mode,card)=>p.evaluate(([mode,card])=>{
    const set=n=>{window.result=n;const box=document.querySelector('#card');box.replaceChildren();studioMedia.render(box,n)}
    studioMedia.open({mode,card,insert:set,replace:set})
  },[mode,card])
  const click=name=>p.getByRole('button',{name}).first().click()
  const result=async()=>{await p.waitForSelector('dialog',{state:'hidden'});return p.evaluate(()=>window.result)}
  await open('note')
  await click(/Notiz\.md/)
  await p.selectOption('.wm-picker select','#Zweiter Abschnitt')
  assert.match(await p.innerText('.wm-preview'),/Text \^eintrag/)
  await click('Karte einfügen')
  const second=await result();assert.equal(second.subpath,'#Zweiter Abschnitt')
  await click('Datei öffnen');await p.waitForSelector('.wm-preview')
  assert.doesNotMatch(await p.innerText('.wm-preview'),/Beispiel/)
  await click('Schließen')
  await open('replace',second)
  await p.selectOption('.wm-picker select','#Titel');await click('Quelle ersetzen')
  assert.equal((await result()).subpath,'#Titel')
  await open('web');await p.fill('input','javascript:alert(1)');await click('Karte einfügen')
  await p.waitForSelector('.wm-error:not(:empty)')
  await p.fill('input','https://example.org/');await click('Karte einfügen')
  assert.equal((await result()).url,'https://example.org/')
  await open('folder');await click(/^Ordner\s*Ordner ›$/);await click('Diesen Ordner einfügen')
  assert.equal((await result()).studioFolder,'Ordner')
  await open('base');await click(/Liste.base/);await p.selectOption('.wm-picker select','#Planung')
  await click('Karte einfügen');assert.equal((await result()).subpath,'#Planung')
  await open('convert',{type:'text',text:'## Browsernotiz\nTest'})
  await click('Notiz speichern');assert.equal((await result()).file,'Notizen/Browsernotiz.md')
  await open('file');await click(/Auszug.pdf/)
  assert.equal((await result()).file,'Auszug.pdf')
  await click('Datei öffnen');await p.waitForSelector('a[download]')
  await click('Schließen')
  assert.deepEqual(errors,[])
})
