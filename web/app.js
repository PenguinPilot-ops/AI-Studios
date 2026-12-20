const $=s=>document.querySelector(s)
const motionPreference=matchMedia('(prefers-reduced-motion: reduce)')
let data={events:[]},connected=false,last='',filter='all',stop=motionPreference.matches,watch=null
const icons={
 file:'M5 3h10l4 4v14H5zM14 3v6h5M9 13h6m-6 4h6',
 office:'M4 21V4h10v17M14 9h6v12M2 21h20M7 8h1m2 0h1m-4 4h1m2 0h1m-4 4h1m2 0h1m6-3h.5m-.5 4h.5',
 board:'M3 3h7v7H3zM14 14h7v7h-7zM14 6h4v4M10 18H6v-4',
 search:'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0M16 16l6 6',
 down:'M6 9l6 6 6-6',view:'M3 4h18v16H3zM3 9h18M10 9v11',
 debug:'M8 6h8v3H8zM6 10h12v5a6 6 0 1 1-12 0zM12 11v9M3 7l3 3M2 14h4M3 21l4-4M21 7l-3 3m4 4h-4m3 7l-4-4M8 3l2 3m6-3-2 3',
 settings:'M3 6h4m4 0h10M3 12h10m4 0h4M3 18h5m4 0h9M7 4h4v4H7zM13 10h4v4h-4zM8 16h4v4H8z',
 chat:'M3 4h18v13H9l-6 4zM7 9h10M7 13h6',close:'M5 5l14 14M5 19L19 5',
 image:'M3 4h18v16H3zM3 17l6-6 6 6 3-3 3 3M17 8h-1v1h1z',
 check:'M3 12l6 6L21 5',code:'M8 6l-6 6 6 6M16 6l6 6-6 6M14 2l-4 20',
 desk:'M3 4h18v13H3z M9 21h6m-3-4v4',flow:'M3 3h7v6H3zm11 12h7v6h-7zM6 9v9h8',staff:'M15 21v-2a6 6 0 0 0-12 0v2M9 3a4 4 0 1 0 .1 0M16 4q6 4 0 7m1 3q5 1 4 7',mail:'M2 5h20v14H2zm1 1 9 7 9-7',clock:'M12 3a9 9 0 1 0 .1 0M12 7v5l4 2',moon:'M20 15A9 9 0 1 1 9 3q-2 12 11 12Z',radio:'M12 10a2 2 0 1 0 .1 0M7 7q-4 5 0 10m10 0q4-5 0-10M4 4q-7 8 0 16m16 0q7-8 0-16',pulse:'M2 12h5l3-9 4 18 3-9h5',next:'M9 6l6 6-6 6',pause:'M8 5v14m8-14v14',play:'M7 4l12 8-12 8Z'}
const icon=id=>'<svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="'+icons[id]+'"/></svg>'
document.querySelectorAll('[data-i]').forEach(x=>x.innerHTML=icon(x.dataset.i))
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')

const timeOptions={timeZone:'Europe/Vienna',hour:'2-digit',minute:'2-digit',second:'2-digit'}
const clockTime=new Intl.DateTimeFormat('de-AT',timeOptions)
const fullTime=new Intl.DateTimeFormat('de-AT',{...timeOptions,day:'2-digit',month:'2-digit',year:'numeric'})
const viennaDay=new Intl.DateTimeFormat('de-AT',{timeZone:'Europe/Vienna',day:'2-digit',month:'2-digit',year:'numeric'})
function dt(s,short=false){
 const at=s?new Date(s).valueOf():NaN
 return Number.isFinite(at)?(short?clockTime:fullTime).format(at):'Unbekannt'
}
function stamp(s){
 const at=Date.parse(s)
 if(!Number.isFinite(at))return 'Unbekannt'
 return (viennaDay.format(at)===viennaDay.format(Date.now())?'':viennaDay.format(at).slice(0,6)+' ')+dt(s,true)
}
const modal=$('#modal'),article=$('#modal article')
function show(title,html,track=null){watch=track;article.innerHTML='<h2>'+esc(title)+'</h2>'+html;if(!modal.open)modal.showModal()}
$('#close').onclick=()=>modal.close()
modal.addEventListener('close',()=>{if(!modal.open)watch=null})
const events=id=>data.events.filter(e=>e.id===id&&e.state)
const latest=id=>data.events.findLast(e=>e.id===id&&e.state)
const linkedAgents=()=>Array.isArray(data.codex?.agents)?data.codex.agents.filter(a=>a.parent==='codex'&&a.id):[]
function observedRound(id){
 const source=data.codex
 if(!connected||source?.link!=='connected'||!(Math.abs(Date.now()-source.checked)<30000))return
 return id==='codex'?source:source.agentLink==='connected'?linkedAgents().find(a=>a.id===id):undefined
}
function runningRound(id,e=latest(id)){
 const r=observedRound(id)
 if(!r?.running||r.finished||!r.begin)return
 if(e?.type==='end'&&Date.parse(e.at)>=r.begin)return
 return r
}
const roster={codex:['Codex',0],herbert:['Herbert',1],flow:['Canvas',2],tafel:['Prompt-Tafel',3],pruefung:['Neon',4],leitung:['Quellen',5],post:['Übergabe',7]}
function name(id){
 if(id==='codex'||id==='herbert')return 'Agent - '+studioPeople[id]
 if(id==='post')return 'Übergabe'
 const label=Object.hasOwn(roster,id)?roster[id][0]:data.events.findLast(e=>e.type==='register'&&e.id===id)?.name||String(id).replace(/^s-[a-f0-9]{6}([a-f0-9]{6})$/,'$1')
 return 'Agent - '+label.replace(/^(?:Agent\s*[-–—]\s*)+/i,'')
}
function avatarIndex(id){return Object.hasOwn(roster,id)?roster[id][1]:6+Math.max(0,team('codex').indexOf(id))%7}
function team(id){
 if(id!=='codex')return []
 const members=new Set()
 // Existing local roles predate the optional parent field. A different parent always wins.
 for(const e of data.events){
   if(!e.state||!e.id||['codex','herbert','dot','post'].includes(e.id))continue
   if(e.parent&&e.parent!=='codex')members.delete(e.id)
   else if(e.parent==='codex'||(e.source==='local'&&['flow','tafel','pruefung','leitung'].includes(e.id)))members.add(e.id)
 }
 for(const a of linkedAgents())if(!['codex','herbert','dot','post'].includes(a.id))members.add(a.id)
 return [...members]
}
const states={working:'In Arbeit',thinking:'Denkt nach',waiting:'Wartet',idle:'In Ruhe',done:'Erledigt',stopped:'Beendet',failed:'Fehler'}
const tones={working:'#5edfff',thinking:'#c297ff',waiting:'#ffca69',idle:'#95aaff',done:'#56ebbc',stopped:'#f1a0c9',failed:'#ff7189',stale:'#b8b8d7',snapshot:'#b9b7ec',unknown:'#b5b7cd',offline:'#a8aaca',demo:'#ffb675',empty:'#887db4'}
const signalSources=['hook','local','mcp']
const liveWindow=60000
function live(e){
 if(!connected||!e||!signalSources.includes(e.source)||!['start','status'].includes(e.type)||!['working','waiting','thinking','idle'].includes(e.state))return false
 const age=Date.now()-Date.parse(e.at)
 return age>=0&&age<liveWindow
}
function signal(e){
 if(!e)return 'unknown'
 if(e.source==='demo')return 'demo'
 if(e.type==='snapshot')return 'snapshot'
 if(!signalSources.includes(e.source)||!Object.hasOwn(states,e.state))return 'unknown'
 if(!(Date.parse(e.at)<=Date.now()))return 'unknown'
 if(e.type==='end'&&['done','stopped','failed'].includes(e.state))return e.state
 if(!connected)return 'offline'
 return live(e)?e.state:'stale'
}
function state(e){
 const key=signal(e)
 return states[key]||({demo:'Demo',stale:'Veraltet',offline:'Offline',snapshot:'Snapshot',unknown:e?'Unbekannt':'Kein Signal'})[key]
}
const stateLabel=state
function origin(e){return ({studio:'Studio-Snapshot',hook:'Codex-Hook',manual:'Manuell',local:'Lokale Meldung',mcp:'MCP',demo:'Demo',briefing:'Übergabe','dev-prompt':'dev-prompt'})[e.source]||'Quelle unbekannt'}
const mailStatus={unconfirmed:'Empfang unbestätigt',sent:'Gesendet · Empfang offen',received:'Empfang bestätigt'}
function summary(e){
 if(e.type==='mail')return mailStatus[e.result]||'Empfang unbekannt'
 if(e.type==='card')return 'Projektkarte'
 if(e.type==='prompt')return 'Entwicklungsauftrag'
 const status=states[e.state]||'Unbekannt'
 if(e.type==='snapshot')return 'Snapshot · '+status
 if(e.type==='end')return 'Ende · '+status
 const now=latest(e.id)===e
 return [now?(live(e)?'Live':state(e)):'Verlauf',e.type==='start'?'Start':'',status].filter(Boolean).join(' · ')
}
function profile(id){
 const list=events(id).reverse(),e=list[0]
 // Without a run ID only pair a start inside this open interval, never across an end.
 let start
 if(e&&e.type!=='snapshot')for(const item of list){
   if(item!==e&&item.type==='end'&&item.run===e.run)break
   if(item.type==='start'&&item.run===e.run){start=item;break}
 }
 const round=observedRound(id)
 const details=(round?.begin?'<section><b>Codex-Status · '+(runningRound(id)?'Runde aktiv':round.finished?'Runde beendet':'Ende offen')+'</b><p>Beginn · '+dt(round.begin)+(round.finished?'<br>Ende · '+dt(round.end):'')+'</p></section>':'')+
   '<p>'+esc(state(e))+' · '+(live(e)?'Live · ':'')+esc(e?origin(e):'Keine Arbeitsmeldung')+'</p>'+
   '<p><b>'+esc(e?.task)+'</b></p><p>Beginn · '+dt(start?.at)+'<br>Ende · '+dt(e?.type==='end'?e.at:null)+'<br>Letztes Signal · '+dt(e?.at)+' Wien</p>'+
   ''
 const body=(id==='herbert'?'<p>Platzhalter · Nicht verbunden</p><p>Dieser Platz ist für '+esc(studioPeople.herbert)+' reserviert. Frühere Meldungen stehen im Verlauf.</p>':details)+
   '<button id="openBoard">Workspace</button><button id="openSources">Quellen</button>'+
   (id==='herbert'||id==='codex'?'<button id="manual">Snapshot eintragen</button>'+(window.studioLeadMotion?'<button id="openLeadPreview">Figur &amp; Mimik</button>':''):'')+list.map(entry).join('')
 show(name(id),body,()=>profile(id))
 $('#openBoard').onclick=()=>{modal.close();$('#workspace').click()}
 $('#openSources').onclick=sources
 if($('#manual'))$('#manual').onclick=()=>snapshot({id,name:name(id)})
 if($('#openLeadPreview'))$('#openLeadPreview').onclick=()=>{
   show(name(id)+' · Figur & Mimik','<div class="lead-preview" data-lead-preview></div><button id="backToProfile">Zurück zum Profil</button>')
   window.studioLeadMotion.preview(id)
   $('#backToProfile').onclick=()=>profile(id)
 }
}
function detail(f){profile(f.id)}
function entry(e){
 const label=e.type==='mail'?name(e.from)+' → '+name(e.to):name(e.id)
 return '<section><small>'+esc(label)+' · '+dt(e.at)+' · '+esc(origin(e))+'<br>'+esc(summary(e))+'</small><p><b>'+esc(e.task||e.summary)+'</b></p>'+esc(e.note)+'</section>'
}
window.addEventListener('studio-aliases',()=>refresh())
function refresh(arrivals){
 window.renderOffice?.()
 feed(arrivals)
 if(modal.open&&watch)watch()
}

function debugNumber(key,min,max,fallback){
 const n=window.studioDebug?.[key]
 return Number.isFinite(n)?Math.min(max,Math.max(min,n)):fallback
}
function feed(arrivals){
 window.feedChanges?.(arrivals)
 const members=team('codex')
 const list=data.events.filter(e=>e.state||e.type==='mail').filter(e=>
   filter==='all'||(filter==='team'?members.includes(e.id||e.from)||members.includes(e.to):[e.id,e.from,e.to].includes(filter))
 ).reverse().slice(0,100)
 const el=$('#stream'),offset=el.scrollTop
 const pop=debugNumber('popMs',0,1500,550)
 el.style.setProperty('--pop-ms',pop+'ms')
 el.innerHTML=list.map(e=>{
   const id=e.id||e.from,current=e.state&&latest(id)===e
   const label=e.type==='mail'?name(id)+' → '+name(e.to):name(id)
   const color=tones[current?signal(e):'stale']
   const isNew=pop&&!stop&&arrivals?.has(e)
   return '<button class="activity'+(isNew?' is-new':'')+'" style="--tone:'+color+'"><canvas aria-hidden="true"></canvas><div>'+
     '<div class="rowTop" style="color:'+['#c4a4ff','#ffbf85','#67e3d4','#ff9fb9','#83c5ff','#e1b5ff'][avatarIndex(id)%6]+'"><b>'+esc(label)+'</b><time title="'+dt(e.at)+' Wien">'+stamp(e.at)+'</time></div>'+
     '<span>'+esc(e.task||e.summary)+'</span>'+(e.note?'<p>'+esc(e.note)+'</p>':'')+
     '<label class="'+(current&&live(e)?'fresh':'')+'">'+esc(summary(e))+' · '+esc(origin(e))+'</label></div></button>'
 }).join('')||'<p>Keine Meldungen.</p>'
 el.querySelectorAll('button').forEach((b,i)=>{
   const e=list[i]
   avatar(b.firstChild,e.id||e.from)
   b.onanimationend=()=>b.classList.remove('is-new')
   b.onclick=()=>e.id?profile(e.id):openMail()
 })
 el.scrollTop=offset
}
document.querySelectorAll('[data-choice]').forEach(b=>b.onclick=()=>{
 filter=b.dataset.choice
 document.querySelectorAll('[data-choice]').forEach(el=>el.classList.toggle('chosen',el===b))
 $('#stream').scrollTop=0;feed()
})
function sources(){
 const v=data.codex||{}
 const links={connected:'Statusabruf aktiv',error:'Fehler beim Abruf',starting:'Verbindung läuft',missing:'Zuordnung fehlt'}
 const linkText=key=>connected?links[key]||'Kein Statusabruf':'Offline · letzter Stand'
 function dates(a){
   return 'Chat aktualisiert · '+dt(a.updated)+'<br>Rundenbeginn · '+dt(a.begin)+'<br>Rundenende · '+dt(a.finished&&a.end?a.end:null)
 }
 show('Signalquellen',
   '<p>Lokaler Feed · '+(connected?(streamOpen?'verbunden · Direktmeldungen':'verbunden · regelmäßiger Abruf'):'offline')+'</p>'+
   '<section><b>'+esc(name('codex'))+' · '+linkText(v.link)+'</b><p>'+dates(v)+'</p>Chat-Zeitstempel allein belegen keine aktuelle Tätigkeit.</section>'+
   '<section><b>'+esc(name('herbert'))+' · Platzhalter</b><p>Nicht verbunden. Übergaben kannst du manuell kopieren.</p></section>'+
   '<section><b>Projektteam · '+linkText(v.agentLink)+'</b><p>Letzte Abfrage · '+dt(v.checked)+'</p>'+
   linkedAgents().map(a=>'<p><b>'+esc(name(a.id))+'</b><br>'+dates(a)+'</p>').join('')+(v.agentsMore?'<p>Weitere Projektmitarbeiter vorhanden.</p>':'')+'</section>'+
   '<section>Live gilt für Signale der letzten 60 Sekunden. Codex-Hooks melden Kategorien. Lokale Meldungen und MCP beruhen auf Angaben der Absender. Snapshots sind Momentaufnahmen. Nur eine Endmeldung bestätigt den Abschluss. Alle Zeiten gelten für Wien.<p><a href="/hilfe" target="_blank" rel="noopener">Details und Datenschutz</a></p></section>',sources)
}
$('#link').onclick=$('#sources').onclick=sources

let streamOpen=false,pending,again=false,loaded=false,expiryTimer,pollTimer
let handoffKey
// Canonicalise historical Dot events without touching the event log.
function normalise(e){
 if(e.id==='dot')e.id='herbert'
 if(e.from==='dot')e.from='herbert'
 if(e.to==='dot')e.to='herbert'
 return e
}
function update(arrivals){
 const v=data.codex||{}
 const handoffs=connected?data.handoffs:null
 const nextKey=JSON.stringify(handoffs)
 if(handoffKey!==nextKey){
   handoffKey=nextKey
   window.dispatchEvent(new CustomEvent('studio-handoffs',{detail:handoffs}))
   window.dispatchEvent(new Event('studio-jobs'))
 }
 $('#link span').textContent=window.studioBrowser?'Browsermodus':connected?'Lokaler Feed':'Offline';$('#link').classList.toggle('ok',connected)
 $('#sources span').textContent=!connected?'Server offline':v.link==='connected'?name('codex')+' · Chat-Update '+dt(v.updated,true):'Lokaler Feed · Quellen'
 const fresh=data.events.filter(e=>live(e)&&latest(e.id)===e)
 clearTimeout(expiryTimer)
 if(fresh.length){
   // Expire the label even when the stream stays quiet.
   const expires=fresh.reduce((t,e)=>Math.min(t,Date.parse(e.at)+liveWindow),Infinity)
   expiryTimer=setTimeout(()=>update(),Math.max(1,expires-Date.now()+1))
 }
 const key=[data.events.length,JSON.stringify(data.events.at(-1)),connected,fresh.length,v.link,v.agentLink,!!observedRound('codex'),v.running,v.finished,v.begin,v.end,linkedAgents().map(a=>[a.id,a.running,a.finished,a.begin,a.end])].join()
 if(key!==last){last=key;refresh(arrivals)}
 else if(modal.open&&watch===sources)sources()
}
function poll(){
 if(pending){again=true;return pending}
 clearTimeout(pollTimer)
 pending=(async()=>{
   do{
     again=false
     let arrivals
     try{
       const res=await fetch('/api/state',{cache:'no-store',signal:AbortSignal.timeout(4500)})
       if(!res.ok)throw Error()
       const next=await res.json()
       next.events=next.events.map(normalise)
       const length=data.events.length
       if(loaded&&next.events.length>length&&(!length||next.events[length-1]?.at===data.events[length-1].at)){
         arrivals=new Set(next.events.slice(length))
       }
       data=next;connected=loaded=true
     }catch{connected=false}
     update(arrivals)
   }while(again)
 })().finally(()=>{
   pending=null
   pollTimer=setTimeout(poll,streamOpen&&connected?8000:1500)
 })
 return pending
}
function listen(){
 if(window.studioBrowser||!window.EventSource)return
 const stream=new EventSource('/api/live')
 stream.onopen=()=>{streamOpen=true}
 // Only trust the filtered /api/state response. Stream data is an invalidation hint.
 stream.onmessage=()=>poll()
 stream.onerror=()=>{streamOpen=false;poll()}
}
$('#history').onclick=()=>show('Zeitleiste · Wien',data.events.filter(e=>e.state||['mail','card','prompt'].includes(e.type)).reverse().map(entry).join('')||'Noch keine Meldungen')
let replayTimer
function openMail(){
 const mail=data.events.filter(e=>e.type==='mail').reverse()
 show('Hauspost',mail.map((e,i)=>entry(e)+'<button data-r="'+i+'">▷ Rückblick</button><br>').join('')||'Noch keine Post')
 document.querySelectorAll('[data-r]').forEach(b=>b.onclick=()=>{
   modal.close();$('#office').click()
   const e=mail[b.dataset.r],toast=$('#toast')
   toast.hidden=false
   toast.innerHTML='<i class="lift" aria-hidden="true">'+icon('mail')+'</i><div>Rückblick · '+esc(name(e.from))+' → '+esc(name(e.to))+'<br><small>'+esc(summary(e))+' · '+dt(e.at)+'</small></div>'
   clearTimeout(replayTimer)
   replayTimer=setTimeout(()=>toast.hidden=true,4500)
 })
}
function pause(){
 document.body.dataset.studioPaused=String(stop)
 if(stop)document.querySelectorAll('#stream .is-new,#tafel .pt-change').forEach(el=>el.classList.remove('is-new','pt-change'))
 const button=$('#pause')
 if(button)button.textContent=stop?'Animationen fortsetzen':'Animationen pausieren'
}
motionPreference.addEventListener('change',ev=>{if(ev.matches){stop=true;pause()}})
pause()
function clock(){$('#time').textContent=dt(Date.now(),true).slice(0,5)}
clock();setInterval(clock,1000)
window.addEventListener('studio-debug',()=>{
 document.body.style.setProperty('--studio-glow',debugNumber('glow',0,2,1))
 $('#stream').style.setProperty('--pop-ms',debugNumber('popMs',0,1500,550)+'ms')
})
document.addEventListener('visibilitychange',()=>{if(!document.hidden){update();poll()}})
function snapshot(f){
 const options=Object.entries(states).map(([key,label])=>'<option value="'+key+'">'+label+'</option>').join('')
 show('Momentaufnahme','<form><p>'+esc(f.name)+' · manuelle Angabe, kein Live-Signal</p><p><input required maxlength="84" placeholder="Kurze Aufgabe ohne private Daten"></p><select aria-label="Status">'+options+'</select><button>Speichern</button></form>')
 $('#modal form').onsubmit=async ev=>{
   ev.preventDefault()
   const res=await fetch('/api/snapshot',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:f.id,task:$('#modal form input').value,state:$('#modal form select').value})})
   if(!res.ok)return alert('Kurze Aufgabe ohne Links oder vertrauliche Daten eingeben.')
   await poll();detail(f)
 }
}





