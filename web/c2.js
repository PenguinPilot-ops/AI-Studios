// C2 keeps project membership, visible seats and example illustrations separate.
;(()=>{
 const deskOrder=[1,2,3,4,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23]
 const examples=['','Bild zeichnen','Chip prüfen','Ton mischen','Layout prüfen','','','Posen zeichnen','Tests prüfen','Quellen prüfen','Server prüfen','Paket bauen','Frage klären','Anleitung schreiben','Version starten','Zugriff prüfen','Daten auswerten','Aufgaben ordnen','Tempo messen','Text übersetzen','Team ergänzen','Wien erkunden','Licht setzen','Riff aufnehmen']
 const symbols=['','image','debug','pulse','view','code','board','play','check','search','desk','code','chat','board','play','settings','pulse','board','pulse','chat','staff','office','moon','pulse']
 const pad=n=>String(n).padStart(2,'0')
 const seatsPerPage=6
 let art,page=0,demo=false,active=[],pageCount=1,unseen=0
 const room=$('#room'),side=$('#side'),feedPanel=$('#feed'),layout=$('#layout')
 const small=matchMedia('(max-width:1120px)')
 const wide=()=>!$('#board').hidden
 const roleFor=id=>{
   const registered=data.events.findLast(e=>e.id===id&&e.type==='register')
   const k={Belegung:16,Medien:1,Text:13}[registered?.room]
   if(Number.isInteger(k))return k
   const label=name(id).toLocaleLowerCase('de')
   return deskOrder.find(k=>label.includes(art.roles[k].name.toLowerCase()))||
    (/zeich|design|illustr|pixel/.test(label)?1:/test|pruef|prüfung/.test(label)?8:/chat|support/.test(label)?12:
      /planung|ressour|dispo/.test(label)?17:/layout|workflow|flow/.test(label)?4:/recherch/.test(label)?9:
      /mobil|neon/.test(label)?2:deskOrder[Array.from(id).reduce((a,c)=>a+c.charCodeAt(0),0)%deskOrder.length])
 }
 function pendingStart(id,e){
   const a=observedRound(id)
   if(!a?.begin||a.end||a.running||a.finished||Date.now()<a.begin||Date.now()-a.begin>liveWindow)return
   if(e&&Date.parse(e.at)>=a.begin)return
   return a
 }
 function occupants(){
   const linked=new Map(linkedAgents().map(a=>[a.id,a]))
   return team('codex').filter(id=>{
     if(/^missing-?no$/i.test(id))return false
     const e=latest(id),a=linked.get(id)
     if(runningRound(id,e))return true
     if(window.isArchived?.(id))return false
     if(pendingStart(id,e))return true
     const end=a?.finished&&a.end?+new Date(a.end):0
     if(e?.type==='end'||e?.type==='snapshot'||e?.source==='demo'||!e)
       return false
     return signalSources.includes(e.source)&&!(end&&end+999>=Date.parse(e.at))
   })
 }
 function short(s){
   const t=String(s||'').trim().replace(/^(?:Agent\s*[-–—]\s*)?[^ ]+\.(m?js|html|css)\s*/i,'')
   return t.split(/\s+/).slice(0,4).join(' ')
 }
 function label(id){
   if(window.studioBrowser&&id==='codex')return {mode:'unknown',task:'Browsermodus',status:'Nicht verbunden',full:name(id)+' · Nicht verbunden'}
   if(id==='herbert')return {mode:'unknown',task:'Platzhalter',status:'Nicht verbunden',full:name(id)+' · Platzhalter · Nicht verbunden'}
   const e=latest(id),mode=signal(e)
   const open=pendingStart(id,e)
   if(open)return {mode:'snapshot',task:'Start · '+stamp(open.begin),status:'Status offen',full:name(id)+' · Start erfasst · '+dt(open.begin)+' · Ende offen'}
   const round=runningRound(id,e)
   if(round&&(!live(e)||Date.parse(e.at)<round.begin)){
     return {mode:'snapshot',task:'Seit '+stamp(round.begin),status:'Runde aktiv',full:name(id)+' · Codex-Status · Runde seit '+dt(round.begin)+' · Keine aktuelle Aufgabenmeldung'}
   }
   return {mode,task:mode==='stale'?'Zuletzt · '+stamp(e.at):mode==='offline'?'Verbindung prüfen':
     e?.type==='snapshot'?'Momentaufnahme':e?.type==='end'?'Ende · '+stamp(e.at):short(e?.task)||'Keine Arbeitsmeldung',
     status:(live(e)?'Live · ':'')+state(e),
     full:[name(id),state(e),e?.task,e&&origin(e),e&&dt(e.at)].filter(Boolean).join(' · ')}
 }
 function lead(el,id){
   const boss=id==='codex', s=label(id),pose={working:4,thinking:5,waiting:3,idle:1,done:6,failed:7,stopped:2}[s.mode]??0
   el.dataset.mode=s.mode;el.dataset.agent=id
   el.style.setProperty('--tone',tones[s.mode])
   el.title=s.full;el.setAttribute('aria-label',s.full)
   const bio='<span class="bio"><small>'+(boss?'Leitung':'Assistenz')+'</small><strong>'+esc(name(id))+'</strong><span>'+icon(boss?'board':'flow')+esc(s.task)+'</span><em>'+esc(s.status)+'</em></span>'
   const e=latest(id)
   const sourceEvent=boss&&connected&&e&&signalSources.includes(e.source)&&e.type!=='snapshot'?Date.parse(e.at):0
   if(window.studioLeadMotion)window.studioLeadMotion.render(el,id,pose,bio,s.mode,connected,sourceEvent)
   else el.innerHTML=(boss?'<img src="/codex.png" alt="">':'<span class="peng" style="background-position:'+pose%4*100/3+'% '+(pose>=4?100:0)+'%"></span>')+bio
   el.onclick=()=>window.studioBrowser?window.openStudioSetup():profile(id)
 }
 function seat(slot,id){
   const b=document.createElement(id||demo?'button':'div')
   b.className='desk';b.dataset.slot=slot+1
   const k=demo?deskOrder[page*seatsPerPage+slot]:id?roleFor(id):null
   if(!k){
     b.dataset.mode='empty';b.title=demo?'Vorschau · Freier Platz':'Freier Platz'
     const artfile=art.empty[[4,6,5,3,7,2][slot]]
     b.innerHTML='<span class="scene free"><img alt="" src="/c2/'+artfile+'"></span><span class="cap"><strong>Freier Platz</strong><span>'+(demo?'Vorschau':'Platz '+pad(page*seatsPerPage+slot+1))+'</span></span>'
     if(demo)b.onclick=()=>previewStudio(false)
     return b
   }
   const role=art.roles[k],r=role.screen
   const s=demo?{mode:'demo',task:examples[k],status:'Beispiel',full:'Rollen-Vorschau · '+role.name}:label(id)
   b.dataset.agent=demo?'':id;b.dataset.mode=s.mode;b.style.setProperty('--tone',tones[s.mode])
   b.title=s.full;b.setAttribute('aria-label',s.full)
   const task=demo||live(latest(id))&&s.mode!=='snapshot'?s.task:s.mode==='stale'?short(latest(id)?.task):s.status
   const text=task.trim()
   const screen='--x:'+r.x+'%;--y:'+r.y+'%;--w:'+r.w+'%;--h:'+r.h+'%'
   b.innerHTML='<span class="scene" style="'+screen+'"><img alt="" src="/c2/'+role.file+'"><span class="monitor">'+(text?'<b>'+esc(text)+'</b>':icon(symbols[k]))+'</span></span>'+
    '<span class="cap"><strong>'+esc(demo?'Agent - '+role.name:name(id))+'</strong><span>'+esc(s.task)+'</span><em>'+esc(s.status)+'</em></span>'
   b.onclick=()=>demo?show('Vorschau · Agent - '+role.name,'<p>Beispielmotiv ohne aktiven Einsatz.</p><img class="sample" alt="" src="/c2/'+role.file+'">'):profile(id)
   return b
 }
 // Measure the actual screen, including custom sizes from the debug menu.
 // Use shorter wording only when the full task does not fit at a readable size.
 const fitLabels=new ResizeObserver(entries=>{
   for(const {target:el} of entries){
     const label=el.querySelector('b')
     if(!el.isConnected||!label||!el.clientWidth||!el.clientHeight)continue
     const full=el.dataset.full||label.textContent
     el.dataset.full=full
     const short=full.replace(/Platzbelegung/gi,'Plätze').replace(/Textwerkzeuge/gi,'Text')
       .replace(/Medienkarten/gi,'Medien').replace(/Verbindung prüfen/gi,'Verbindung')
     const max=Math.min(19,parseFloat(getComputedStyle(el).fontSize))
     const fits=()=>label.scrollWidth<=label.clientWidth&&label.scrollHeight<=el.clientHeight-2
     outer: for(const value of new Set([full,short,short.split(' ')[0]])){
       label.textContent=value
       for(let size=max;size>=Math.min(8,max);size-=.5){
         label.style.fontSize=size+'px'
         if(fits())break outer
       }
     }
     if(!fits()){
       label.style.fontSize='7px'
       let cut=label.textContent
       while(!fits()&&cut.length>1){cut=cut.slice(0,-1);label.textContent=cut+'…'}
     }
   }
 })
 let previous=new Set()
 function render(){
   lead($('#boss'),'codex');lead($('#assistant'),'herbert')
   if(!art)return
   active=occupants()
   pageCount=Math.max(1,Math.ceil((demo?deskOrder.length:active.length)/seatsPerPage))
   page=Math.min(pageCount-1,page)
   fitLabels.disconnect()
   {
     const wing=$('#left')
     const fragment=document.createDocumentFragment()
     for(let i=0;i<seatsPerPage;i++)fragment.append(seat(i,active[page*seatsPerPage+i]))
     const focus=wing.contains(document.activeElement)?document.activeElement.dataset.slot:null
     wing.replaceChildren(fragment)
     for(const el of wing.querySelectorAll('.monitor')){
       fitLabels.observe(el)
       const desk=el.closest('.desk')
       if(!demo&&!previous.has(desk.dataset.agent)&&!stop)desk.classList.add('arriving')
     }
     if(focus)wing.querySelector('[data-slot="'+focus+'"]')?.focus({preventScroll:true})
   }
   if(!demo)previous=new Set(active)
   $('#pageLabel').textContent=(demo?'Beispiel ':'Büro ')+pad(page+1)+' / '+pad(pageCount)
   $('#pageNext').disabled=$('#pagePrev').disabled=pageCount<2
   officePages.hidden=pageCount<2 || wide()
   window.dispatchEvent(new Event('studio-seating'))
 }
 window.renderOffice=render
 // Additional agents share the left wing across pages.
 const officePages=document.createElement('span')
 officePages.id='officePages';officePages.hidden=true;officePages.setAttribute('role','group');officePages.setAttribute('aria-label','Büroseiten')
 officePages.innerHTML='<button id="pagePrev" type="button" title="Vorherige Büroseite" aria-label="Vorherige Büroseite">‹</button><span id="pageLabel" aria-live="polite"></span><button id="pageNext" type="button" title="Nächste Büroseite" aria-label="Nächste Büroseite">›</button>'
 $('#top').append(officePages)
 window.addEventListener('studio-workspace',()=>{officePages.hidden=pageCount<2 || wide()})
 $('#pagePrev').onclick=()=>{page=(page+pageCount-1)%pageCount;render()}
 $('#pageNext').onclick=()=>{page=(page+1)%pageCount;render()}
 const exit=document.createElement('button')
 exit.id='demoExit';exit.hidden=true;exit.textContent='Beispiele beenden ×'
 $('#top').append(exit)
 window.previewStudio=(on=true)=>{
   if(wide())$('#office').click()
   demo=on;exit.hidden=!on;page=0;document.body.classList.toggle('demo',on);render()
 }
 exit.onclick=()=>previewStudio(false)
 function guest(){
   if(!stop&&!document.hidden&&!wide()){
     const m=$('#missing')
     m.style.left=Math.random()>.5?'23%':'72%';m.hidden=false
     setTimeout(()=>m.hidden=true,3200)
   }
   setTimeout(guest,120000+Math.random()*540000)
 }
 setTimeout(guest,45000+Math.random()*250000)
 const portraits=new Map()
 window.avatar=(canvas,id)=>{
   const ctx=canvas.getContext('2d')
   const role=art&&typeof id==='string'&&id!=='codex'&&id!=='herbert'?art.roles[roleFor(id)]:null
   const url=id==='herbert'?'/c2/herbert.png':role?'/c2/'+role.file:'/codex.png'
   if(!portraits.has(url)){
     const image=new Image()
     image.src=url
     portraits.set(url,image)
   }
   const img=portraits.get(url)
   canvas.width=canvas.height=90
   const draw=()=>{
     if(id==='herbert')ctx.drawImage(img,0,0,img.width/4,img.height/2,0,0,90,90)
     else if(!role)ctx.drawImage(img,0,0,90,90)
     else ctx.drawImage(img,role.screen.x<30?420:10,50,335,335,0,0,90,90)
   }
   if(img.naturalWidth)draw()
   else img.addEventListener('load',draw,{once:true})
 }
 function count(n){
   unseen=n
   for(const el of [$('#unread'),$('#panelToggle b')]){el.hidden=!n;el.textContent=n>99?'99+':n}
 }
 function toggle(visible=side.hidden){
   side.hidden=!visible
   layout.classList.toggle('no-side',!visible)
   $('#panelToggle').setAttribute('aria-expanded',String(visible))
   if(visible&&!feedPanel.hidden)count(0)
 }
 function tab(id){
   for(const b of side.querySelectorAll('.tabs [aria-controls]')){
     const active=b.id===id
     document.getElementById(b.getAttribute('aria-controls')).hidden=!active
     b.setAttribute('aria-pressed',String(active))
   }
   $('#recent').hidden=id==='feedTab'
   toggle(true)
   window.dispatchEvent(new CustomEvent('studio-tab',{detail:id}))
 }
 window.togglePanel=()=>side.hidden?toggle(true):!feedPanel.hidden?tab('chatTab'):toggle(false)
 $('#panelToggle').onclick=()=>toggle()
 $('#panelClose').onclick=()=>toggle(false)
 for(const b of side.querySelectorAll('.tabs [aria-controls]'))b.onclick=()=>tab(b.id)
 $('#recent').onclick=()=>tab('feedTab')
 small.onchange=()=>toggle(!small.matches&&!wide())
 window.addEventListener('studio-workspace',e=>toggle(!small.matches&&!e.detail.open))
 toggle(!small.matches)
 window.feedChanges=arrivals=>{
   const fresh=[...(arrivals||[])].filter(e=>e.state||e.type==='mail')
   if(fresh.length&&(side.hidden||feedPanel.hidden))count(unseen+fresh.length)
   const last=data.events.findLast(e=>e.state||e.type==='mail')
   $('#recent').innerHTML=icon('pulse')+'<span>'+esc(last?name(last.id||last.from)+' · '+(last.task||last.summary):'Live-Feed öffnen')+'</span>'
   $('#recent').hidden=!feedPanel.hidden
   if(fresh.length&&!stop)$('#recent').animate([{background:'#673f66',transform:'translateY(4px)'},{background:'transparent',transform:'none'}],debugNumber('popMs',0,1500,550))
 }
 render()
 fetch('/c2/manifest.json').then(r=>r.json()).then(m=>{art=m;render();feed()}).catch(()=>show('Grafiken','Das Grafikpaket fehlt. Bitte den lokalen Server neu starten.'))
 poll();listen()
})()


// Command palette and user preferences. Permissions are never inferred from board text.
;(()=>{
 const prefs='ai-studios.c2.options'
 let opts={}
 try{opts=JSON.parse(localStorage.getItem(prefs)||'{}')||{}}catch{}
 function apply(){
   document.body.classList.toggle('large-type',!!opts.large)
   if(opts.paused!==undefined)stop=!!opts.paused
   pause()
 }
 function save(){try{localStorage.setItem(prefs,JSON.stringify(opts))}catch{}apply()}
 apply()
 const go=id=>{modal.close();$(id).click()}
 function jump(id){
   modal.close()
   if(matchMedia('(max-width:1120px)').matches)$('#side').hidden=true
   if(!window.studioBoard.focus(id))show('Workflow','Die Karte ist auf dieser Tafel nicht verfügbar.')
   else $('#workflow').scrollIntoView?.({block:'nearest'})
 }
 const actions=[
   ['Büro','office',()=>go('#office')],
   ['Workspace · Vollbild','board',()=>go('#workspace')],
   ['Figuren & Posen','image',()=>jump('1340ce689fed2b15')],
   ['Alle Karten einpassen','flow',()=>go('[data-do="fit"]')],
   ['Studio-Chat','chat',()=>go('#chatTab')],
   ['Live-Feed','pulse',()=>go('#feedTab')],
   ['Aufträge und Team','staff',()=>{modal.close();window.openTeam()}],
   ['Quellen','radio',sources],['Hauspost','mail',openMail],['Zeitleiste','clock',()=>go('#history')],
   ['Einstellungen','settings',()=>go('#settings')],
   ['Anime-Rollen ansehen','image',()=>{modal.close();previewStudio()}]
 ]
 function buttons(container,entries){
   container.replaceChildren()
   for(const [text,ic,action]of entries){
     if(window.studioBrowser&&/^(Figuren & Posen|Chat einblenden|Seitenleiste|Studio-Chat|Live-Feed|Aufträge und Team|Quellen|Hauspost|Zeitleiste|Hilfe und Datenschutz)/.test(text))continue
     const b=document.createElement('button')
     b.type='button';b.innerHTML=icon(ic)+'<span>'+esc(text)+'</span>'+icon('next')
     b.onclick=action;container.append(b)
   }
 }
 $('#viewOptions').onclick=()=>{
   show('Ansicht','<div class="cmd"></div>')
   buttons($('.cmd'),[
     ['Figuren & Posen','image',actions[2][2]],actions[3],
     [$('#side').hidden?'Chat einblenden':'Seitenleiste ausblenden','chat',()=>{modal.close();$('#panelToggle').click()}],
     [document.body.classList.contains('demo')?'Vorschau beenden':'Anime-Rollen ansehen · Beispiele','image',()=>{modal.close();previewStudio(!document.body.classList.contains('demo'))}],
     actions[6],actions[8],actions[9]
   ])
 }
 $('#settings').onclick=()=>{
   show('Einstellungen','<section><label><input id="larger" type="checkbox"> Größere Schrift im Büro</label><p><label><input type="checkbox" id="paused"> Animationen pausieren</label></p></section><div class="cmd"></div>')
   for(const [id,key]of [['#larger','large'],['#paused','paused']]){
     const el=$(id);el.checked=key==='paused'?stop:!!opts[key]
     el.onchange=()=>{opts[key]=el.checked;save()}
   }
   buttons($('.cmd'),[['Einrichtung & Namen','staff',()=>{modal.close();window.openStudioSetup()}],actions[7],actions[6],['Studio-Chat und Kontext','chat',()=>{go('#chatTab');$('#chSettings').click()}],['Hilfe und Datenschutz','file',()=>window.open('/hilfe','_blank','noopener')]])
 }
 function search(){
   show('Suche','<input id="searchBox" aria-label="Suche" placeholder="Karte, Agent oder Befehl …" autocomplete="off"><div id="results" class="cmd"></div>')
   const input=$('#searchBox'),results=$('#results')
   const updateResults=()=>{
     const q=input.value.toLowerCase().trim()
     const commands=actions.slice()
     if(!$('#debug').hidden)commands.push(['Studio Debug','debug',()=>go('#debug')])
     const people=['codex','herbert',...team('codex')].map(id=>[name(id),'staff',()=>window.studioBrowser?go('#link'):profile(id)])
     const cards=window.studioBoard.search(q).slice(0,30).map(n=>['Karte · '+n.title,'board',()=>jump(n.id)])
     buttons(results,[...commands,...people].filter(a=>a[0].toLowerCase().includes(q)).concat(cards))
     if(!results.children.length)results.textContent='Keine Treffer'
   }
   input.oninput=updateResults
   input.onkeydown=e=>{
     if(e.key==='Enter')results.firstElementChild?.click()
     if(e.key==='ArrowDown'){e.preventDefault();results.firstElementChild?.focus()}
   }
   results.onkeydown=e=>{
     if(e.key==='ArrowDown'){e.preventDefault();e.target.nextElementSibling?.focus()}
     if(e.key==='ArrowUp'){e.preventDefault();(e.target.previousElementSibling||input).focus()}
   }
   updateResults();input.focus()
 }
 $('#search').onclick=search
 document.addEventListener('keydown',e=>{
   if(e.key.toLowerCase()==='k'&&(e.ctrlKey||e.metaKey)&&!document.querySelector('dialog[open]')){e.preventDefault();search()}
   if(e.key==='Escape'&&!document.querySelector('dialog[open]')&&matchMedia('(max-width:1120px)').matches&&!$('#side').hidden)$('#panelClose').click()
 })
})()
