// Standalone web edition. No account, local server or shared database.
;(()=>{
 window.studioBrowser=true
 const images=new Map()
 const database=new Promise((resolve,reject)=>{
   const open=indexedDB.open('ai-studios-workflow',1)
   open.onupgradeneeded=()=>open.result.createObjectStore('studio')
   open.onsuccess=()=>resolve(open.result)
   open.onerror=()=>reject(open.error)
 })
 function transaction(db,id,change){
   return new Promise((resolve,reject)=>{
     const tx=db.transaction('studio',change?'readwrite':'readonly')
     const store=tx.objectStore('studio'), read=store.get(id)
     let result
     read.onsuccess=()=>{
       result=change?change(read.result):read.result
       if(change&&result!==undefined)store.put(result,id)
     }
     tx.oncomplete=()=>resolve(result)
     tx.onabort=()=>reject(tx.error||Error('Speichern fehlgeschlagen'))
   })
 }
 window.studioImage=file=>images.get(file)||''
 async function image(db,file){
   if(images.has(file))return
   const blob=await transaction(db,file)
   if(blob instanceof Blob&&!images.has(file))images.set(file,URL.createObjectURL(blob))
 }
 window.studioRequest=async(path,options={})=>{
   const url=new URL(path,location.origin)
   if(url.pathname==='/api/state')return Response.json({events:[],codex:{link:'off'}})
   if(url.pathname==='/api/boards')return Response.json({active:'default',boards:[{id:'default',name:'Mein Studio'}]})
   if(url.pathname==='/api/images'){
     const type={ 'image/gif':'gif','image/png':'png','image/webp':'webp','image/jpeg':'jpg'}[options.body?.type]
     if(!type)return new Response(null,{status:415})
     const file='Bilder/'+crypto.randomUUID()+'.'+type
     await transaction(await database,file,()=>options.body)
     images.set(file,URL.createObjectURL(options.body))
     return Response.json({file})
   }
   if(url.pathname!=='/api/graph')return Response.json({error:'Nur in der lokalen Version verfügbar.'},{status:404})
   const db=await database
   const initial={rev:'empty',nodes:[],edges:[]}
   let graph
   if(options.method==='POST'){
     const next=JSON.parse(options.body)
     graph=await transaction(db,'graph',current=>{
       if(next.rev!==(current||initial).rev)return undefined
       return {...next,rev:crypto.randomUUID()}
     })
     if(!graph)return new Response(null,{status:409})
   }else graph=await transaction(db,'graph')||initial
   if(url.searchParams.get('since')===graph.rev)return new Response(null,{status:204})
   await Promise.all(graph.nodes.filter(n=>n.type==='file'&&n.file).map(n=>image(db,n.file)))
   return Response.json(graph)
 }
 document.addEventListener('DOMContentLoaded',()=>{
   const $=s=>document.querySelector(s)
   $('#right').innerHTML='<section class="browserInfo"><span>WEB · 1.1 BETA</span><h2>Dein Studio</h2><p>Diese Tafel gehört zu deinem Browserprofil. Sie wird hier automatisch gespeichert. Beim Löschen der Websitedaten geht sie verloren.</p><button id="saveView">Ansicht als PNG sichern</button><button id="sampleTeam">Beispielteam ansehen</button></section>'+
   '<section class="browserInfo local"><span>LOKALE VERSION</span><h2>Mit Codex arbeiten</h2><p>Für Projektchat, Live-Feed und Tokenanzeige brauchst du die lokale Version und dein eigenes Codex-Konto.</p><a download href="/AI-Studios-1.1.zip">AI Studios herunterladen</a><p>ZIP entpacken und unter Windows <b>Start.cmd</b> öffnen. Anleitung und Quellcode liegen bei.</p></section>'
   $('#saveView').onclick=()=>$('[data-do="export"]').click()
   $('#sampleTeam').onclick=()=>window.previewStudio(!document.body.classList.contains('demo'))
   const label=()=>{$('#sampleTeam').textContent=document.body.classList.contains('demo')?'Beispiele beenden':'Beispielteam ansehen'}
   new MutationObserver(label).observe(document.body,{attributes:true,attributeFilter:['class']})
   $('#link').onclick=window.openStudioSetup
   $('#link').title='Einrichtung und lokale Version'
   $('#link').setAttribute('aria-label',$('#link').title)
 })
})()
