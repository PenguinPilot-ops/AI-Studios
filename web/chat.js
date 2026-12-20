// The studio conversation lives only in this tab. The feed never receives its content.
;(()=>{
  const root=document.getElementById('chatPanel')
  if(!root)return
  const paths={
    plus:'M12 4v16M4 12h16',send:'M12 20V4m-7 7 7-7 7 7',
    stop:'M5 5h14v14H5z',info:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 11v5m0-9v.5',
    card:'M7 14L17 4a3 3 0 1 1 4 4L9 20a5 5 0 0 1-7-7L13 2M8 15l9-9',
    image:'M3 4h18v16H3zM3 17l6-6 6 6 3-3 3 3M17 8h-1v1h1z',
    close:'M5 5l14 14M5 19L19 5',copy:'M5 15H3V3h12v2M8 8h13v13H8z',
    dots:'M4 12h.2M12 12h.2M20 12h.2',refresh:'M20 5v6h-6M20 11a8 8 0 1 0-1.6 6',
    flow:'M3 3h7v7H3zM14 14h7v7h-7zM14 6h4v4M10 18H6v-4'
  }
  const glyph=key=>'<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="'+(key==='dots'?3:1.9)+'" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[key]+'"/></svg>'
  const avatar='<img class="ch-avatar" src="/codex.png" alt="">'
  const button=(key,title,id,word='')=>'<button type="button" title="'+title+'" aria-label="'+title+'" id="'+id+'">'+glyph(key)+word+'</button>'
  root.innerHTML=`
    <div class="ch-head">${avatar}<strong>Agent - Codex</strong>
      ${button('plus','Neuer Studio-Chat','chNew')}${button('dots','Chatoptionen','chSettings')}
    </div>
    <div class="ch-log" role="log" aria-label="Studio-Chat">
      <div class="ch-meta">Eigenständig · Nur in diesem Tab</div>
      <div class="ch-empty">
        <h3>Woran arbeiten wir?</h3>
        <p>Hier antwortet Codex in einem eigenen Verlauf. Für dieses Projektgespräch wähle „Codex-Chat“. Mit „Auftrag“ kannst du direkt eine Aufgabe anlegen.</p>
        <button type="button" id="chStarter">${glyph('flow')} Idee in Schritte aufteilen</button>
      </div>
      <div class="ch-messages"></div>
    </div>
    <div class="ch-compose">
      <div id="chState" role="status"></div>
      <div class="ch-target"><span id="chWho"></span><button type="button" id="chOrder" disabled>＋ Auftrag</button></div>
      <div class="ch-draft">
        <div id="chAttachments"></div>
        <textarea id="chPrompt" rows="2" maxlength="8000" aria-label="Nachricht an Codex" placeholder="Schreib an Codex …"></textarea>
        <div class="ch-buttons">
          ${button('card','Ausgewählte Karte anhängen','chCard','Karte')}
          ${button('image','Bild anhängen','chImage','Bild')}
          <button type="button" id="chSubmit" disabled>Senden ${glyph('send')}</button>
        </div>
      </div>
      <input id="chFile" hidden type="file" accept="image/png,image/jpeg,image/webp">
      <button type="button" id="chNote" title="Verbindung und Verlauf einstellen">${glyph('info')}<span>Verbindung wird geprüft …</span></button>
    </div>
    <dialog id="chDialog" aria-labelledby="chTitle"><div class="ch-dlghead"><h3 id="chTitle"></h3>${button('close','Schließen','chClose')}</div><div id="chBody"></div></dialog>`
  const $=s=>root.querySelector(s)||document.querySelector(s)
  const prompt=$('#chPrompt'), submit=$('#chSubmit'),log=$('.ch-log'),dialog=$('#chDialog'),body=$('#chBody')
  document.body.append(dialog)
  const turns=[]
  let mode='loading',why='',pending,reading=false,card,photo,share=true,dispatch=false
  function el(parent,tag,cls,text){
    const elem=document.createElement(tag)
    elem.className=cls
    if(text!==undefined)elem.textContent=text
    parent.append(elem)
    return elem
  }
  const status=t=>{$('#chState').textContent=t}
  function action(parent,label,go,style=''){
    const b=el(parent,'button',style,label)
    b.type='button'
    b.addEventListener('click',go)
    return b
  }
  function popup(title){
    $('#chTitle').textContent=title
    body.replaceChildren()
    if(!dialog.open)dialog.showModal()
  }
  $('#chClose').onclick=()=>dialog.close()
  dialog.onclose=()=>body.replaceChildren()
  function update(){
    const busy=!!pending||reading
    $('#chWho').textContent='Codex · '+(pending?'Angefragt':mode==='ready'?(turns.length?'Antwort erhalten':'Angemeldet'):mode==='offline'?'Offline':'Prüfe …')
    $('#chWho').dataset.ready=String(mode==='ready'&&!pending&&turns.length>0)
    $('#chOrder').disabled=busy||!prompt.value.trim()
    for(const n of [prompt,$('#chNew'),$('#chStarter'),$('#chCard'),$('#chImage'),...root.querySelectorAll('#chAttachments button')])n.disabled=busy
    submit.disabled=!pending&&(reading||mode==='loading'||!prompt.value.trim())
    const submitMode=pending?'Stopp':mode==='offline'?'Kopieren':'Senden'
    submit.classList.toggle('ch-stop',!!pending)
    submit.innerHTML=submitMode+' '+glyph(pending?'stop':mode==='offline'?'copy':'send')
    const hint=mode==='loading'?'Verbindung wird geprüft …':mode==='offline'?'Codex offline · Kopieren oder erneut prüfen':
      'Über dein Codex-Konto · '+(share&&turns.length?'mit '+Math.min(turns.length,3)+' letzten Dialog'+(turns.length===1?'':'en'):'nur diese Nachricht')
    $('#chNote span').textContent=hint
    $('#chNote').title=mode==='offline'?why:'Nachrichten und ausdrücklich gestartete Codex-Aufträge nutzen dein Kontingent.'
  }
  async function check(){
    mode='loading';dispatch=false;update()
    try{
      const response=await fetch('/api/chat',{cache:'no-store',signal:AbortSignal.timeout(10000)})
      if(!response.ok)throw Error()
      const info=await response.json()
      dispatch=info.dispatch===true
      mode=info.ready?'ready':'offline';why=info.reason||''
    }catch{mode='offline';why='Der lokale Chat-Dienst ist nicht erreichbar.'}
    update()
  }
  function settings(){
    popup('Studio-Chat')
    el(body,'p','',mode==='ready'?'Codex ist angemeldet. Nachrichten und gestartete Codex-Aufträge nutzen dein Kontingent.':why||'Verbindung wird geprüft …')
    el(body,'p','','Der Chat berät dich. Über das Plus kannst du einen getrennten Codex-Lauf starten, der Projektdateien lesen und ändern darf. '+studioPeople.herbert+' erhält den Auftrag erst, wenn du ihn selbst übergibst.')
    el(body,'p','','Dieser Tab hat einen eigenen Verlauf. Die Nachricht und die sichtbaren Anhänge gehen an Codex. Andere Chats und die übrige Tafel bleiben außen vor.')
    const label=el(body,'label','ch-choice')
    const toggle=el(label,'input','')
    toggle.type='checkbox';toggle.checked=share
    toggle.onchange=()=>{share=toggle.checked;update()}
    label.append('Bis zu drei vorherige Fragen und Antworten als Text mitsenden')
    el(body,'p','','Anhänge werden nur für eine Anfrage gesendet. Beim Neuladen endet dieser Chat.')
    action(body,'Verbindung prüfen',()=>{dialog.close();check()})
  }
  $('#chSettings').onclick=$('#chNote').onclick=settings
  $('#chNew').onclick=()=>{
    if(!turns.length&&!prompt.value&&!card&&!photo){prompt.focus();return}
    popup('Neuer Studio-Chat')
    el(body,'p','','Dieser Verlauf, der Entwurf und die Auswahl der Anhänge werden aus dem Tab entfernt.')
    action(body,'Verlauf leeren und neu beginnen',()=>{
      turns.length=0;prompt.value='';card=photo=undefined
      $('.ch-messages').replaceChildren()
      $('.ch-empty').hidden=false
      dialog.close();attachments();status('');prompt.focus()
    },'ch-primary')
  }
  $('#chStarter').onclick=()=>{
    if(!prompt.value)prompt.value='Teile meine Idee in drei konkrete nächste Schritte auf. '
    prompt.focus();update()
  }
  function preview(item){
    popup(item.title)
    if(item.url)el(body,'img','ch-large').src=item.url
    else el(body,'p','ch-pre',item.text)
  }
  function attachments(){
    const list=$('#chAttachments')
    list.replaceChildren()
    for(const item of [card,photo].filter(Boolean)){
      const wrap=el(list,'div','ch-chip')
      const b=action(wrap,'',()=>preview(item))
      if(item.url){const img=el(b,'img','');img.src=item.url;img.alt=''}
      else b.innerHTML=glyph('flow')
      el(b,'span','',item.title)
      b.title='Anhang prüfen'
      const clear=action(wrap,'',()=>{if(item===card)card=undefined;else photo=undefined;attachments();status('')})
      clear.innerHTML=glyph('close');clear.setAttribute('aria-label','Anhang entfernen')
    }
    update()
  }
  async function attachImage(file,source){
    if(!file||reading||pending)return
    reading=true;update();status('')
    try{
      const data=source?await fetch('/api/files/'+source.file.split('/').map(encodeURIComponent).join('/')).then(r=>r.ok?r.blob():Promise.reject()):file
      if(!['image/png','image/jpeg','image/webp'].includes(data.type)||data.size>10485760)throw Error()
      const url=await new Promise((ok,fail)=>{
        const reader=new FileReader()
        reader.onload=()=>ok(reader.result);reader.onerror=fail
        reader.readAsDataURL(data)
      })
      const img=new Image()
      img.src=url
      await img.decode()
      photo={title:source?.title||file.name||'Bild',url,id:source?.id}
    }catch{status('Bitte ein lesbares PNG, JPG oder WebP mit höchstens 10 MB wählen.')}
    finally{reading=false;attachments()}
  }
  $('#chCard').onclick=()=>{
    const s=window.studioBoard?.selected()
    if(!s)return status('Wähle zuerst eine Karte auf der Tafel und klicke dann auf „Karte“.')
    if(s.type==='file'&&s.file)return attachImage(true,s)
    const text=(s.text||s.title||'').trim()
    if(!text||text.length>12000)return status('Bitte eine Textkarte mit bis zu 12.000 Zeichen wählen.')
    card={id:s.id,title:s.title||text.split('\n')[0],text}
    status('');attachments()
  }
  $('#chImage').onclick=()=>$('#chFile').click()
  $('#chFile').onchange=e=>{attachImage(e.target.files[0]);e.target.value=''}
  prompt.onpaste=e=>{
    const f=e.clipboardData?.files?.[0]
    if(f?.type.startsWith('image/')){e.preventDefault();attachImage(f)}
  }
  prompt.oninput=()=>{status('');update()}
  prompt.onkeydown=e=>{
    if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();submit.click()}
  }
  // Task drafts and dispatch are separate from the advisory chat.
  const board=window.studioBoard
  const charge='Startet einen eigenen Codex-Lauf in AI Studios. Er darf Projektdateien lesen und ändern und nutzt dein Kontingent.'
  const phases={queued:'Wartet auf Übernahme',working:'In Arbeit',done:'Erledigt',blocked:'Rückfrage',stopped:'Gestoppt',failed:'Fehler',unknown:'Abschluss offen'}
  const busyJob=j=>j?.state==='working'||j?.state==='queued'
  const details=el(document.body,'dialog','ch-job')
  details.setAttribute('aria-label','Auftragsdetails')
  let inspected=null,opening=0
  details.onclose=()=>{inspected=null;opening++}
  function showJob(title){
    details.replaceChildren()
    const head=el(details,'div','ch-dlghead')
    el(head,'h3','',title)
    action(head,'×',()=>details.close()).setAttribute('aria-label','Schließen')
    if(!details.open)details.showModal()
  }
  async function sendOrder(cardId,task,command='start'){
    const r=await fetch('/api/dispatch',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({action:command,confirm:true,recipient:'codex',cardId,task}),signal:AbortSignal.timeout(15000)})
    const data=await r.json()
    if(!r.ok)throw Error(data.error||'Bitte den Auftragsstatus prüfen.')
    return data
  }
  async function copyOrder(text){
    try{await navigator.clipboard.writeText(text);return true}catch{return false}
  }
  function showManual(text,manual=false){
    inspected=null
    showJob('Übergabe an '+studioPeople.herbert)
    const area=el(details,'textarea','ch-task')
    area.readOnly=true;area.value=text
    area.setAttribute('aria-label','Auftrag für '+studioPeople.herbert)
    const note=el(details,'p','',manual?'Kopieren war nicht möglich. Markierten Auftrag mit Strg+C kopieren und in '+studioPeople.herbert+' einfügen.':'Kopiere den Auftrag und füge ihn in '+studioPeople.herbert+' ein. Es erfolgt kein automatischer Versand.')
    action(details,'Auftrag kopieren',async()=>{
      if(await copyOrder(text))note.textContent='Kopiert. Jetzt im Chat mit '+studioPeople.herbert+' einfügen.'
      else{area.select();note.textContent='Bitte mit Strg+C kopieren.'}
    },'ch-primary')
    if(manual)area.select()
  }
  async function showOrder(id){
    const card=board.assignment(id)
    if(card?.recipient==='herbert')return showManual(card.task)
    inspected=id
    const seq=++opening
    if(!details.open)showJob('Auftrag laden …')
    let job
    try{
      const response=await fetch('/api/jobs',{cache:'no-store',signal:AbortSignal.timeout(5000)})
      if(!response.ok)throw Error()
      job=(await response.json()).jobs.find(j=>j.cardId===id)
    }catch{
      if(seq===opening){
        showJob('Status nicht erreichbar')
        action(details,'Erneut prüfen',()=>showOrder(id))
      }
      return
    }
    if(seq!==opening)return
    showJob('Agent - '+studioPeople.codex+(job?' · #'+job.id:''))
    el(details,'strong','ch-phase',job?phases[job.state]:'Nicht gestartet')
    el(details,'p','ch-pre',job?.task||card?.task||'Karte nicht gefunden.')
    if(job?.result)el(details,'p','ch-result',job.result)
    if(job?.updated)el(details,'small','','Letzte Änderung · '+new Date(job.updated).toLocaleString('de-AT',{timeZone:'Europe/Vienna'})+' Wien')
    if(job&&card&&card.task!==job.task)el(details,'p','','Die Karte wurde seit der Übergabe bearbeitet. Hier steht der ursprüngliche Auftrag.')
    const msg=el(details,'p','')
    if(!job&&card&&!card.closed&&dispatch&&mode==='ready'){
      el(details,'p','',charge)
      action(details,'Codex beauftragen',async e=>{
        e.target.disabled=true
        try{
          if(!await board.save())throw Error('Karte noch nicht gespeichert.')
          await sendOrder(id,card.task)
          if(inspected===id)showOrder(id)
        }catch(error){msg.textContent=error.message;e.target.disabled=false}
      },'ch-primary')
    }else if(busyJob(job)){
      action(details,'Auftrag stoppen',async e=>{
        e.target.disabled=true
        try{await sendOrder(id,undefined,'stop');msg.textContent='Stopp angefordert. Bereits gespeicherte Änderungen bleiben erhalten.'}
        catch{msg.textContent='Bitte Status erneut prüfen.';e.target.disabled=false}
      })
    }
    action(details,'Status prüfen',()=>showOrder(id))
  }
  window.openStudioAssignment=showOrder
  function reflect(button,job,online=true){
    const state=online?(job?phases[job.state]:'Nicht gestartet'):'Status offen'
    button.textContent='Agent - '+studioPeople.codex+' · '+state+'  ›'
  }
  window.addEventListener('studio-handoffs',e=>{
    if(inspected&&details.open)showOrder(inspected)
    for(const b of document.querySelectorAll('[data-job-card]')){
      reflect(b,e.detail?.find(j=>j.cardId===b.dataset.jobCard),Array.isArray(e.detail))
    }
  })
  function task(answer,source,draft,add,status=message=>{$('#chState').textContent=message}){
    if(add.dataset.card){
      if(add.dataset.jobCard)return showOrder(add.dataset.card)
      const found=board.assignment(add.dataset.card)
      if(found?.recipient==='herbert')return showManual(found.task)
      if(!board.focus(add.dataset.card))status('Die Karte wurde entfernt.')
      else if(matchMedia('(max-width:1120px)').matches)document.getElementById('panelClose').click()
      return
    }
    popup('Als Aufgabe übernehmen')
    const form=el(body,'div','ch-order')
    const text=answer.replace(/[\x60*_#]+/g,'').trim()
    const title=el(form,'input','ch-task-title')
    title.maxLength=80;title.placeholder='Titel der Aufgabe'
    title.setAttribute('aria-label','Titel der Aufgabe')
    title.value=(draft?.title||text.split(/[\n.!?]/)[0]||'Aufgabe').trim().slice(0,80)
    const input=el(form,'textarea','ch-task')
    input.maxLength=360;input.placeholder='Was soll erledigt werden?'
    input.setAttribute('aria-label','Aufgabentext bearbeiten')
    input.value=(draft?.task||text.slice(text.startsWith(title.value)?title.value.length:0).trim()).slice(0,360)
    const shortened=!draft && text.length>title.value.length+input.value.length+4
    const heading=el(form,'div','ch-brief',shortened?'Text gekürzt · Auftrag vor dem Start prüfen':'Kurzfassung bearbeiten')
    form.prepend(heading)
    const boardChoice=document.querySelector('#boardSelect')
    el(form,'div','ch-context',(boardChoice.selectedOptions[0]?.textContent||'Workflow')+' · '+(source?'Mit der Ausgangskarte verknüpft':'Neue Aufgabe'))
    const people=el(form,'div','ch-people')
    people.setAttribute('role','group');people.setAttribute('aria-label','Wer soll die Aufgabe übernehmen?')
    const who=el(form,'div','ch-brief','Wer soll die Aufgabe übernehmen?')
    people.before(who)
    const info=el(form,'div','ch-explain')
    const error=el(form,'div','ch-order-error');error.setAttribute('role','alert')
    const actions=el(form,'div','ch-confirm')
    let recipient='codex',saving=false
    const peopleButtons=['codex','herbert'].map((key,i)=>{
      const b=action(people,'',()=>choose(key),'ch-person')
      const face=el(b,'i',key)
      face.setAttribute('aria-hidden','true')
      const label=el(b,'span','','Agent - '+(i?studioPeople.herbert:studioPeople.codex))
      el(label,'small','',i?'Manuelle Übergabe':'Projekt bearbeiten')
      return b
    })
    const save=action(actions,'Nur speichern',()=>finish(null),'ch-save')
    const send=action(actions,'',()=>finish(recipient),'ch-primary')
    function choose(key){
      recipient=key
      const manual=key==='herbert'
      peopleButtons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===Number(manual))))
      send.disabled=!manual&&(!dispatch||mode!=='ready')
      send.textContent=manual?'Für '+studioPeople.herbert+' kopieren':studioPeople.codex+' beauftragen →'
      info.textContent=manual?'Speichert die Karte und kopiert nur diesen Auftrag. Füge ihn selbst im Chat mit '+studioPeople.herbert+' ein.':
        send.disabled?'Codex ist derzeit nicht verbunden. Du kannst die Aufgabe speichern.':charge
      error.textContent=''
    }
    choose(recipient)
    function lock(value){
      saving=value
      for(const field of [title,input,save,send,...peopleButtons,$('#chClose')])field.disabled=value
      dialog.oncancel=value?e=>e.preventDefault():null
      if(!value)choose(recipient)
    }
    async function finish(target){
      if(saving)return
      if(boardChoice.value==='alpha'){error.textContent='Alpha ist das Archiv. Wähle im Workflow zuerst AI Studios Beta.';return}
      const titleText=title.value.trim().replace(/^[-*+]\s+\[[ xX]\]\s*/,'').trim()
      if(!titleText){error.textContent='Gib der Aufgabe einen Titel.';title.focus();return}
      const content=[titleText,input.value.trim()].filter(Boolean).join('\n')
      if(target==='codex'&&/[\0<>]|https?:|@|sk-|bearer |password|passwort|api.?key|\\|[a-zA-Z0-9_=-]{32}/i.test(content)){
        error.textContent='Für Codex bitte kurz formulieren. Entferne Links, Pfade, Sonderzeichen und vertrauliche Angaben.';return
      }
      lock(true)
      const id=board?.addTask(content,source,target)
      if(!id){lock(false);error.textContent='Karte konnte nicht angelegt werden. Tafel und Ausgangskarte prüfen.';return}
      add.dataset.card=id
      add.textContent='Aufgabe im Workflow öffnen  ›'
      if(target==='codex')add.dataset.jobCard=id
      try{
        send.textContent='Speichert …'
        if(!await board.save()){
          status('Speichern offen. Bitte den Workflow prüfen. Keine Übergabe gestartet.');return
        }
        if(target==='codex'){
          send.textContent='Start wird angefragt …'
          const {job}=await sendOrder(id,content)
          reflect(add,job)
          status('Auftrag #'+job.id+' · '+phases[job.state])
        }else if(target==='herbert'){
          add.textContent='Agent - '+studioPeople.herbert+' · Übergabe öffnen  ›'
          if(await copyOrder(content))status('Karte gespeichert. Auftrag kopiert. Jetzt bei '+studioPeople.herbert+' einfügen.')
          else{status('Karte gespeichert. Manuelle Übergabe offen.');showManual(content,true)}
        }else status('Aufgabe gespeichert. Kein Auftrag gestartet.')
      }catch(err){
        if(target==='codex')add.textContent='Agent - '+studioPeople.codex+' · Status prüfen  ›'
        status('Karte angelegt. '+(err instanceof TypeError?'Auftragsstatus prüfen.':err.message))
      }finally{
        $('#chClose').disabled=false
        dialog.oncancel=null
        dialog.close()
      }
    }
  }
  async function copy(text){
    try{await navigator.clipboard.writeText(text);status('Text kopiert. Kein Versand an Codex.')}
    catch{
      popup('Text zum Kopieren')
      const area=el(body,'textarea','ch-task');area.value=text;area.readOnly=true;area.select()
    }
  }
  function renderTurn(question,answer,source,items,draft){
    $('.ch-empty').hidden=true
    const box=$('.ch-messages')
    const user=el(box,'div','ch-user')
    for(const item of items){
      const b=action(user,'',()=>preview(item))
      b.innerHTML=glyph(item.url?'image':'flow')
      el(b,'span','',item.title)
    }
    el(user,'div','ch-pre',question)
    const bot=el(box,'div','ch-bot')
    bot.innerHTML=avatar;bot.append('Agent - '+studioPeople.codex)
    const c=action(bot,'',()=>copy(answer))
    c.innerHTML=glyph('copy');c.setAttribute('aria-label','Antwort kopieren')
    el(box,'div','ch-pre',answer)
    const add=action(box,'',()=>task(answer,source,draft,add),'ch-add')
    add.innerHTML=glyph('plus')+'Als Aufgabe übernehmen'
    log.scrollTop=log.scrollHeight
  }
  submit.onclick=async()=>{
    if(pending){pending.abort();return}
    const message=prompt.value.trim()
    if(!message||reading||mode==='loading')return
    if(mode==='offline'){
      await copy([message,card?.text].filter(Boolean).join('\n\n'))
      if(photo&&!dialog.open)status('Text kopiert. Bitte das Bild separat anhängen.')
      return
    }
    const history=share?turns.slice(-3):[]
    const data={send:true,message,history,card:card?.text,image:photo?.url.split(',')[1]}
    pending=new AbortController()
    status('Anfrage an Codex läuft …');update()
    try{
      const r=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:pending.signal})
      const answer=await r.json()
      if(!r.ok||!answer.text){
        status(answer.error||'Keine Antwort. Dein Entwurf bleibt erhalten.')
        if(r.status===503){mode='offline';why=answer.error}
        return
      }
      turns.push({question:message,answer:answer.text.slice(0,16000)})
      renderTurn(message,answer.text,card?.id||photo?.id,[card,photo].filter(Boolean),answer.draft)
      card=photo=undefined;prompt.value='';attachments();status('')
    }catch{
      status(pending.signal.aborted?'Gestoppt. Dein Entwurf bleibt erhalten.':'Verbindung unterbrochen. Dein Entwurf bleibt erhalten.')
    }finally{
      pending=null;update()
      if(!root.hidden&&!dialog.open)prompt.focus()
    }
  }
  function draftTask(text,source,container,notify=status){
    const b=document.createElement('button')
    b.className='ch-add';b.hidden=true
    b.onclick=()=>task(text,source,null,b,notify)
    container.append(b)
    dialog.addEventListener('close',()=>{if(b.dataset.card)b.hidden=false;else b.remove()},{once:true})
    b.click()
  }
  $('#chOrder').onclick=()=>draftTask(prompt.value.trim(),card?.id||photo?.id,$('.ch-messages'))
  window.studioConversations={task,draftTask}
  window.addEventListener('focus',()=>{if(!pending&&mode!=='loading')check()})
  check()
})()
