// Static browser edition. Only copy UI resources into a separate output directory.
import fs from 'node:fs'
import {join,resolve,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
const base=dirname(fileURLToPath(import.meta.url)),web=join(base,'web')
const dest=resolve(process.argv[2]||'dist')
if(dest===web||dest===base)throw Error('Use a separate output directory.')
fs.mkdirSync(dest,{recursive:true})
const files=['index.html','setup.js','browser.js','format.js','media.js','workflow-tools.js','board.js','office.js','app.js','lead-motion.js','c2.js','setup.css','browser.css','format.css','media.css','workflow-tools.css','chat.css','conversations.css','editor.css','studio.css','usage.css']
for(const file of files){
  let body=fs.readFileSync(join(web,file),'utf8')
  if(file==='index.html')body=body.replace('<script src="setup.js">','<script src="browser.js"></script><script src="setup.js">')
   .replace('</head>','<link rel="stylesheet" href="browser.css"></head>')
   .replace(/<script src="(team|chat|conversations|usage)\.js"><\/script>/g,'')
   .replace(/<aside id="right"[\s\S]*?<\/aside>/,'<aside id="right" aria-label="Mein Studio"></aside>')
  if(['board.js','app.js','media.js'].includes(file))body=body.replaceAll('fetch(','window.studioRequest(')
  if(file==='app.js')body=body.replace('pollTimer=setTimeout(poll,','if(!window.studioBrowser)pollTimer=setTimeout(poll,')
  if(file==='office.js')body=body.replace(/Änderungen werden automatisch im lokalen Obsidian-Canvas[^<]+/,'Deine Tafel wird in diesem Browserprofil gespeichert. Mit „Aktualisieren“ liest du die letzte lokale Version ein.')
  if(file==='board.js')body=body.replace('Änderungen aus Obsidian geladen.','Änderungen aus dem Browser geladen.')
  fs.writeFileSync(join(dest,file),body)
}
for(const path of fs.readdirSync(join(web,'c2'),{recursive:true})){
  const file=path.replaceAll('\\','/')
  if(!/^(manifest\.json|(?:codex|herbert|missing|K\d+|empty\d+)\.png|lead\/(codex|herbert)\/(?:[a-z]+\.png|turn\.webp))$/.test(file))continue
  const to=join(dest,'c2',file)
  fs.mkdirSync(dirname(to),{recursive:true})
  fs.copyFileSync(join(web,'c2',file),to)
}
fs.copyFileSync(join(web,'c2','codex.png'),join(dest,'codex.png'))
if(process.argv[3])fs.copyFileSync(process.argv[3],join(dest,'AI-Studios-1.0.zip'))
else for(const file of ['index.html','setup.js','browser.js']){
  const path=join(dest,file)
  fs.writeFileSync(path,fs.readFileSync(path,'utf8').replaceAll('/AI-Studios-1.0.zip','/source.txt').replaceAll(' download href',' href').replaceAll('" download>','">').replaceAll('herunterladen','bezugsquelle öffnen'))
  fs.writeFileSync(join(dest,'source.txt'),'Der Betreiber hat für diese Instanz keinen lokalen Download bereitgestellt.')
}
