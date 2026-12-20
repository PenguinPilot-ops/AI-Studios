// UI aliases are separate from transport identifiers and message contents.
;(()=>{
 const key='ai-studios:team:1'
 const clean=s=>String(s||'').trim().replace(/^(?:Agent\s*[-–—]\s*)+/i,'').trim()
 const valid=s=>typeof s==='string'&&/^[\p{L}\p{N}][\p{L}\p{N}\p{M} ._-]{0,15}$/u.test(s)
 const people=window.studioPeople={codex:'Codex',herbert:'Herbert'}
 let saved=false
 try{
   const a=JSON.parse(localStorage.getItem(key))
   if(valid(a?.codex)&&valid(a?.herbert)){people.codex=a.codex;people.herbert=a.herbert;saved=true}
 }catch{}
 const web=!!window.studioBrowser
 const box=document.createElement('dialog')
 box.id='welcome'
 box.setAttribute('aria-labelledby','welcomeTitle')
 box.innerHTML='<form><header><span>AI Studios</span><span id="step"></span></header><div class="wbar"><i></i></div>'+
 '<h2 id="welcomeTitle" tabindex="-1"></h2><section><p>Gib deiner Studioleitung und deiner Assistenz eigene Namen. Du kannst sie später in den Einstellungen ändern.</p>'+
 ['codex','herbert'].map((id,i)=>'<label class="person"><img alt="" src="/c2/lead/'+id+'/neutral.png"><span>'+(i?'Assistenz · Herbert':'Leitung · Codex')+'<input autocomplete="off" maxlength="24" name="'+id+'" required></span></label>').join('')+
 '</section><section hidden><p id="context"></p><div id="options"><button type="button" id="discover">Projektchats suchen</button><div hidden id="choices"><select aria-label="Projektchat"></select><label class="consent"><input type="checkbox"> Diesen Chat mit diesem lokalen Studio verknüpfen und den Verlauf beim Start automatisch laden.</label></div></div>'+
 '<a hidden href="/AI-Studios-1.0.zip" download>Lokale Version herunterladen · ZIP</a></section>'+
 '<section hidden><p>Deine erste Idee braucht nur eine Karte.</p><ol><li><b>Neu</b> öffnet die Auswahl für Bubbles, Notizen und Aufgaben.</li><li>Ziehe eine Karte an ihren Platz. Mit dem <b>Pinsel</b> zeichnest du direkt auf der Tafel.</li><li>Mit <b>Workspace</b> füllt die Tafel das Fenster.</li></ol><p id="where"></p></section>'+
 '<p role="status" id="notice"></p><footer><button type="button" id="skip">Überspringen</button><button type="button" id="back">Zurück</button><button class="primary">Weiter</button></footer></form>'
 document.body.append(box)
 const $=s=>box.querySelector(s), form=$('form'), msg=$('#notice')
 const inputs=form.elements, consent=$('[type=checkbox]'), list=$('select')
 let step=0, linked=null, pending=false
 const setNames=()=>{
   const set=(sel,value)=>{const el=document.querySelector(sel);if(el)el.textContent=value}
   for(const role of Object.keys(people))set('[data-choice="'+role+'"]',people[role])
   set('#threadPanel .who b','Agent - '+people.codex)
   set('#chatPanel .ch-head strong','Agent - '+people.codex)
   set('#herbertPanel .who b','Agent - '+people.herbert)
   set('#herbertPanel h3','Platz für '+people.herbert)
   const tab=document.querySelector('#herbertTab span'), prompt=document.querySelector('#hbText')
   if(tab)tab.firstChild.nodeValue=people.herbert
   if(prompt)prompt.placeholder='Dein Entwurf für '+people.herbert+' …'
   document.querySelectorAll('.wf-owner i').forEach(i=>{if(i.nextSibling?.nodeType===3)i.nextSibling.nodeValue='Agent - '+people[i.classList.contains('herbert')?'herbert':'codex']})
   window.dispatchEvent(new Event('studio-aliases'))
 }
 function paint(){
   msg.textContent=''
   box.querySelectorAll('section').forEach((el,i)=>{el.hidden=i!==step;el.querySelectorAll('input,select').forEach(x=>x.disabled=el.hidden)})
   $('#step').textContent=(step+1)+' / 3'
   $('.wbar i').style.width=(step+1)*100/3+'%'
   $('#welcomeTitle').textContent=['Wie heißt dein Team?',web?'Wo möchtest du arbeiten?':'Dein Codex-Projekt','Los geht’s im Büro'][step]
   $('#options').hidden=web||linked!==false
   $('a').hidden=!web
   $('#context').textContent=web?'Dein Workflow speichert Änderungen in diesem Browserprofil. Für Projektchat, Agenten und Tokenanzeige entpacke die lokale Version und öffne Start.cmd unter Windows. Die Assistenz bleibt ein Platzhalter.':
    linked===true?'Deine bisherige Zuordnung bleibt erhalten. Der Name ändert nur die Anzeige.':linked===false?'Optional. Melde dich in Codex an und öffne einen Chat im entpackten Studio-Ordner. Die Suche zeigt nur Chats dieses Projekts. Die Assistenz bleibt ein Platzhalter.':'Der lokale Server antwortet gerade nicht. Du kannst die Verbindung später einrichten.'
   $('#where').textContent=web?'Deine Tafel bleibt auf diesem Gerät. Beim Löschen der Websitedaten geht sie verloren.':'Die Tafel wird im lokalen Workflow-Ordner gespeichert.'
   $('#skip').hidden=step!==0
   $('#back').hidden=step===0
   $('.primary').textContent=step===2?'Büro öffnen':step===1&&!$('#options').hidden?(consent.checked?'Verbinden':'Ohne Verbindung weiter'):'Weiter'
   $('#welcomeTitle').focus()
 }
 async function request(input){
   const r=await fetch('/api/setup',input?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input),signal:AbortSignal.timeout(24000)}:{cache:'no-store',signal:AbortSignal.timeout(4000)})
   const json=await r.json()
   if(!r.ok)throw Error(json.error||'Codex ist derzeit nicht erreichbar.')
   return json
 }
 function lock(on){pending=on;box.querySelectorAll('button,select,[type=checkbox]').forEach(x=>x.disabled=on)}
 function finish(){
   try{localStorage.setItem(key,JSON.stringify(people))}catch{msg.textContent='Namen gelten nur für diesen Tab.'}
   setNames();box.close()
 }
 $('#skip').onclick=finish
 $('#back').onclick=()=>{step--;paint()}
 box.oncancel=e=>{if(pending)e.preventDefault()}
 consent.onchange=paint
 list.onchange=()=>{consent.checked=false;paint()}
 $('#discover').onclick=async()=>{
   lock(true);$('#choices').hidden=true;consent.checked=false
   msg.textContent='Suche in deinem Codex-Projekt …'
   try{
     const {chats}=await request({action:'discover'})
     list.replaceChildren(...chats.map(t=>new Option(t.name+' · '+t.key.slice(-5),t.key)))
     $('#choices').hidden=!chats.length
     paint()
     if(!chats.length)msg.textContent='Kein Chat gefunden. Öffne in Codex den Studio-Ordner, lege dort einen Chat an und suche erneut.'
   }catch(e){paint();msg.textContent=e.message}
   finally{lock(false)}
 }
 form.onsubmit=async e=>{
   e.preventDefault()
   if(pending)return
   const c=clean(inputs.codex.value), h=clean(inputs.herbert.value)
   if(!valid(c)||!valid(h)||c.toLowerCase()===h.toLowerCase()){
     msg.textContent='Wähle zwei verschiedene Namen mit je 1 bis 16 Zeichen. Beginne mit einem Buchstaben oder einer Zahl.'
     return
   }
   if(step===1&&!web&&linked===false&&consent.checked&&list.value){
     lock(true);msg.textContent='Prüfe die Zuordnung …'
     try{
       await request({action:'connect',confirm:true,key:list.value})
       linked=true;consent.checked=false
       window.dispatchEvent(new Event('studio-connected'))
     }catch(e){msg.textContent=e.message;return}
     finally{lock(false)}
   }
   if(step===2){people.codex=c;people.herbert=h;finish();return}
   step++;paint()
 }
 window.openStudioSetup=()=>{
   if(box.open)return
   inputs.codex.value=people.codex;inputs.herbert.value=people.herbert
   step=0;consent.checked=false;$('#choices').hidden=true;box.showModal();paint()
 }
 document.addEventListener('DOMContentLoaded',async()=>{
   setNames()
   if(!web)try{linked=(await request()).configured}catch{}
   if((!saved&&(web||linked===false))||new URLSearchParams(location.search).has('einrichten'))window.openStudioSetup()
 })
})()
