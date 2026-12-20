// Only the selected Codex project can receive a chat message. ChatGPT handoff
// is deliberately separate. Never persist drafts or history in the shared graph.
;(()=>{
  const $=id=>document.getElementById(id)
  const ui=window.studioConversations
  const panel=$('threadPanel')
  const board=window.studioBoard
  const text=(container,tag,cls,value)=>{
    const el=document.createElement(tag)
    el.className=cls;el.textContent=value;container.append(el)
    return el
  }
  panel.innerHTML='<div class="ch-head"><img class="ch-avatar" src="/codex.png" alt=""><div class="who"><b>Agent - Codex</b><span id="tcLink" role="status">Nicht verbunden</span></div><button id="tcReset" hidden>Wechseln</button></div>'+
    '<div class="tc-scroll"><section id="tcChoose"><h3>Projektchat wählen</h3><p>Nur lokale Codex-Chats aus AI Studios. Dein Hauptchat kann sich beim Öffnen automatisch verbinden.</p><select id="tcList" aria-label="Codex-Projektchat"></select><p id="tcInfo"></p><button id="tcConnect" class="tc-main" disabled>Verlauf laden und verbinden</button><button id="tcListRefresh">Liste aktualisieren</button></section>'+
    '<section id="tcReader" hidden><div class="tc-row"><button id="tcOlder">Ältere laden</button><button id="tcRefresh">Aktualisieren</button><button id="tcOff">Trennen</button></div><div id="tcLog" role="log" aria-label="Codex-Projektverlauf"></div><div id="tcJobs"></div></section></div>'+
    '<div class="ch-compose"><div id="tcNotice" hidden><span></span><button id="tcCancel" hidden>Zurücknehmen</button></div><div id="tcStatus" role="status"></div><section id="tcWrite" hidden><div class="ch-target"><span id="tcTarget"></span><button id="tcOrder">＋ Auftrag</button></div>'+
    '<div class="ch-draft"><button id="tcAttachment" hidden></button><textarea id="tcPrompt" maxlength="8000" aria-label="Nachricht im Projektchat" placeholder="An Codex im Projektchat …" rows="2"></textarea>'+
    '<div class="tc-row"><button id="tcCard">＋ Karte</button><button id="tcSend" class="tc-main" disabled>Senden ↑</button></div></div><p class="tc-hint" id="tcHint"></p></section></div>'
  const scroller=panel.querySelector('.tc-scroll'), prompt=$('tcPrompt'),log=$('tcLog'),list=$('tcList')
  const identity=document.createElement('div')
  identity.className='tc-identity'
  $('tcReader').prepend(identity)
  let rows=[],session,loading=false,sending,attached,checking=false,connected=false,lastCheck=0
  const drafts=new Map()
  const autoKey='ai-studios:projektchat:aus'
  let manualOff=false,auto=false,autostart=false,nextTry=0,queuing=false
  try{manualOff=localStorage.getItem(autoKey)==='1'}catch{}
  function rememberOff(value){
    manualOff=value
    try{if(value)localStorage.setItem(autoKey,'1');else localStorage.removeItem(autoKey)}catch{}
  }
  const msg=s=>{$('tcStatus').textContent=s}
  const link=(s,on=false)=>{$('tcLink').textContent=s;$('tcLink').dataset.ready=String(on)}
  const busy=()=>loading||sending||queuing
  const statuses={ready:'Verlauf verbunden',busy:'Verbunden · Antwort läuft',uncertain:'Verbunden · Runde offen',unavailable:'Nur lesen'}
  const desc=row=>[row.main?'Hauptchat':'Projektchat',row.model,row.updated&&new Date(row.updated*1000).toLocaleString('de-AT',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Vienna'})].filter(Boolean).join(' · ')
  function controls(){
    $('tcReset').hidden=$('tcReader').hidden=$('tcWrite').hidden=!session
    $('tcChoose').hidden=!!session
    $('tcConnect').disabled=loading||!list.value
    list.disabled=loading||!rows.length
    for(const id of ['tcOff','tcReset','tcRefresh','tcListRefresh','tcOlder','tcCard','tcAttachment'])$(id).disabled=!!busy()
    prompt.disabled=!!busy()
    $('tcOrder').disabled=!!busy()||!prompt.value.trim()
    const queue=session?.canQueue&&['busy','uncertain'].includes(session.state)
    $('tcSend').disabled=!sending&&(loading||queuing||!prompt.value.trim()||!connected||!!session?.ticket||(!queue&&session?.state!=='ready'))
    $('tcSend').textContent=sending?'Stopp':queue?'Einreihen ↑':'Senden ↑'
    $('tcHint').textContent=queue?'Einreihen sendet an die Codex-Warteschlange. Die Nachricht läuft dort mit den Rechten dieses Chats.':
      'Nur Senden oder ein gestarteter Auftrag nutzt KI-Kontingent. Senden läuft mit Lesezugriff.'
    $('tcNotice').hidden=!session?.waiting
    $('tcNotice').firstChild.textContent=session?.ticket?'In Codex vorgemerkt · Antwort offen':(session?.waiting||0)+' in der Codex-Warteschlange'
    $('tcCancel').hidden=!session?.ticket
    $('tcCancel').disabled=!connected||!!busy()
    $('tcAttachment').hidden=!attached
    $('tcAttachment').textContent=attached?'× '+attached.title:''
    if(session){
      $('tcOlder').hidden=!session.more
      $('tcTarget').title=session.chat.name
      link(sending?'Antwort läuft':!connected?'Verbinde erneut …':statuses[session.state],connected&&session.state!=='unavailable')
      identity.textContent=[session.chat.main?'Hauptchat':session.chat.name,session.chat.model].filter(Boolean).join(' · ')
      $('tcTarget').textContent=(session.chat.main?'Hauptchat · ':'An ')+session.chat.name
      $('tcLink').title=identity.textContent+(lastCheck?' · Abgleich '+new Date(lastCheck).toLocaleTimeString('de-AT',{timeZone:'Europe/Vienna'})+' Wien':'')
    }
  }
  async function request(action,extras={},signal){
    const res=await fetch('/api/project-chat',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({action,token:session?.token,...extras}),signal:signal||AbortSignal.timeout(25000)})
    if(action==='send'&&res.ok)return res
    const result=await res.json()
    if(!res.ok)throw Object.assign(Error(result.error||'Verbindung bitte erneut prüfen.'),{status:res.status})
    return result
  }
  const offline=e=>{connected=false;msg(['TypeError','TimeoutError'].includes(e.name)?'Keine Verbindung. Neuer Versuch folgt.':e.message)}
  function showInfo(){
    const row=rows.find(r=>r.key===list.value)
    $('tcInfo').textContent=row?desc(row):'Keine Auswahl'
    controls()
  }
  async function discover(){
    if(busy()||session)return
    loading=true;rows=[];list.replaceChildren();msg('');link('Prüfe Projekt …');showInfo()
    try{
      rows=(await request('list')).chats
      list.replaceChildren(...rows.map(row=>new Option((row.main?'★ ':'')+row.name,row.key)))
      link('Nicht verbunden')
    }catch(e){link('Nicht verbunden');offline(e)}
    finally{loading=false;showInfo()}
  }
  function bubble(parent,user,value,source,meta={}){
    const box=text(parent,'div',user?'ch-user':'tc-reply','')
    if(meta.id)box.dataset.message=meta.id
    if(!user)text(box,'b','ch-bot',meta.progress?studioPeople.codex+' · Update':'Agent - '+studioPeople.codex)
    if(meta.at){
      const time=text(box,'time','tc-time',new Date(meta.at).toLocaleString('de-AT',{timeZone:'Europe/Vienna',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}))
      time.title='Wien'
    }
    const body=text(box,'div','ch-pre',value)
    if(!user&&value&&!meta.progress)addTask(box,body,source)
    return body
  }
  function addTask(box,body,source){
    const add=text(box,'button','ch-add','＋ Als Aufgabe übernehmen')
    add.onclick=()=>ui.task(body.textContent,source,null,add,msg)
  }
  function warnState(){
    if(session.canQueue&&['busy','uncertain'].includes(session.state))msg('')
    else if(session.state==='uncertain')msg('Codex meldet noch kein sicheres Ende. Warte auf den Abschluss im anderen Fenster und aktualisiere.')
    else if(session.state==='busy')msg('Während der Antwort ist Senden gesperrt.')
    else if(session.state==='unavailable')msg('Dieser Chat nimmt gerade keine Nachrichten an.')
    else msg('')
  }
  async function read(action){
    if(busy())return
    const home=action==='home',newLink=action==='connect'||home,older=action==='older'
    loading=true;controls();msg('Lade Verlauf …')
    try{
      const data=await request(action,action==='connect'?{confirm:true,key:list.value}:{})
      if(home&&data.auto===false){
        auto=false
        if(!panel.hidden)link('Nicht verbunden')
        msg('')
        return
      }
      if(home){
        auto=true
        if(!autostart){
          autostart=true
          if((!$('chatPanel').hidden&&!$('chPrompt').value&&!document.querySelector('#chAttachments button')&&!document.querySelector('.ch-messages .ch-user'))||!panel.hidden){
            if($('side').hidden&&!new URLSearchParams(location.search).has('chat')){
              $('threadTab').click()
              $('panelClose').click()
            }else $('threadTab').click()
          }
        }
      }
      const {messages,...meta}=data
      if(newLink){
        session=meta
        if(meta.chat.main)rememberOff(false)
        if(!rows.some(r=>r.key===meta.chat.key)){
          rows=[meta.chat]
          list.replaceChildren(new Option('★ '+meta.chat.name,meta.chat.key))
        }
        const local=drafts.get(meta.chat.key)
        prompt.value=local?.value||'';attached=local?.attached
      }else if(!older)Object.assign(session,meta)
      else session.more=meta.more
      connected=true;lastCheck=Date.now()
      const frag=document.createDocumentFragment(),height=scroller.scrollHeight
      if(!older)log.replaceChildren()
      for(const m of messages)bubble(frag,m.user,m.text,null,m)
      if(!messages.length&&!older)text(frag,'p','muted','Keine sichtbaren Textnachrichten in diesem Abschnitt.')
      if(older)log.prepend(frag)
      else log.append(frag)
      controls();warnState()
      scroller.scrollTop=older?scroller.scrollHeight-height:scroller.scrollHeight
    }catch(e){offline(e);if(home){auto=true;nextTry=Date.now()+4000;link('Verbinde erneut …')}}
    finally{loading=false;controls()}
  }
  async function disconnect(reload){
    if(busy()||!session)return
    const current=session
    rememberOff(true);auto=false
    request('disconnect').catch(()=>{})
    drafts.set(current.chat.key,{value:prompt.value,attached})
    session=null;attached=null;connected=false;prompt.value=''
    log.replaceChildren();$('tcJobs').replaceChildren();$('tcTarget').textContent='';$('tcTarget').title='';identity.textContent=''
    $('tcLink').title='';link('Nicht verbunden');msg('');controls()
    if(reload)await discover()
  }
  async function refresh(){
    if(checking||busy()||!session||document.hidden||panel.hidden||$('side').hidden)return
    const original=session,stamp=session.stamp
    checking=true
    try{
      const data=await request('check',{ack:original.ack})
      if(original!==session||stamp!==session.stamp||busy())return
      if(data.changed||data.stamp!==stamp)return await read('history')
      if(data.added?.length){
        const bottom=scroller.scrollHeight-scroller.clientHeight-scroller.scrollTop<100
        const seen=new Set([...log.querySelectorAll('[data-message]')].map(n=>n.dataset.message))
        for(const m of data.added)if(!seen.has(m.id))bubble(log,m.user,m.text,null,m)
        if(bottom)scroller.scrollTop=scroller.scrollHeight
      }
      const changed=data.state!==session.state||!connected
      Object.assign(session,data);connected=true;lastCheck=Date.now()
      if(changed)warnState()
    }catch(e){
      if(original===session&&!busy()){
        offline(e)
        if(e.status===410)await reconnect(original)
      }
    }
    finally{checking=false;controls()}
  }
  async function reconnect(previous){
    if(previous!==session||busy())return
    try{
      const data=await request('connect',{key:previous.chat.key,confirm:true})
      if(previous!==session||busy()||data.chat.key!==previous.chat.key)return
      const {messages,...meta}=data
      session=meta
      log.replaceChildren()
      for(const m of messages)bubble(log,m.user,m.text,null,m)
      lastCheck=Date.now();connected=true;warnState();controls()
      scroller.scrollTop=scroller.scrollHeight
    }catch(e){if(previous===session)offline(e)}
  }
  window.addEventListener('studio-tab',e=>{
    if(e.detail!=='threadTab')return
    if(!session)discover()
    else if(!loading)refresh()
  })
  function tick(){
    if(session&&Date.now()-lastCheck>35000&&!busy()){connected=false;controls()}
    if(!session&&auto&&!manualOff&&!busy()&&Date.now()>=nextTry&&!document.hidden)read('home')
    else refresh()
  }
  setInterval(tick,2300)
  window.addEventListener('online',tick)
  window.addEventListener('focus',tick)
  document.addEventListener('visibilitychange',refresh)
  list.onchange=showInfo
  $('tcListRefresh').onclick=discover
  $('tcConnect').onclick=()=>read('connect')
  $('tcCancel').onclick=async()=>{
    if(!session?.ticket||busy())return
    queuing=true;controls()
    try{
      await request('cancelQueued',{ticket:session.ticket})
      msg('Aus der Warteschlange entfernt.')
      session.ticket=null;session.waiting=0
    }catch(e){msg(e.message)}
    finally{queuing=false;controls();refresh()}
  }
  $('tcRefresh').onclick=()=>read('history')
  $('tcOlder').onclick=()=>read('older')
  $('tcReset').onclick=()=>disconnect(true)
  $('tcOff').onclick=()=>disconnect(false)
  $('tcAttachment').onclick=()=>{attached=null;controls()}
  $('tcCard').onclick=async()=>{
    const card=board.selected()
    if(!card)return msg('Wähle zuerst eine Karte im Workflow.')
    loading=true;controls()
    try{
      const item={id:card.id,title:card.title}
      if(card.type==='file'){
        const r=await fetch('/api/files/'+card.file.split('/').map(encodeURIComponent).join('/'))
        const blob=await r.blob()
        if(!r.ok||!['image/png','image/jpeg','image/webp'].includes(blob.type)||blob.size>10485760)throw Error()
        item.image=await new Promise((ok,fail)=>{
          const reader=new FileReader()
          reader.onload=()=>ok(reader.result.split(',')[1]);reader.onerror=fail
          reader.readAsDataURL(blob)
        })
      }else{
        item.text=card.text||card.title
        if(!item.text||item.text.length>12000)throw Error()
      }
      attached=item;msg('Diese Karte wird beim Senden mitgeschickt.')
    }catch{msg('Textkarte, PNG, JPG oder WebP bis 10 MB wählen.')}
    finally{loading=false;controls()}
  }
  prompt.oninput=controls
  prompt.onkeydown=e=>{
    if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('tcSend').click()}
  }
  $('tcOrder').onclick=()=>ui.draftTask(prompt.value.trim(),attached?.id,$('tcJobs'),s=>{msg(s);scroller.scrollTop=scroller.scrollHeight})
  $('tcSend').onclick=async()=>{
    if(sending){sending.abort();return}
    const queue=session?.canQueue&&['busy','uncertain'].includes(session.state)
    if(!session||!connected||busy()||session.ticket||(!queue&&session.state!=='ready'))return
    if(Date.now()-lastCheck>35000){await refresh();return}
    const message=prompt.value.trim()
    if(!message)return
    if(queue){
      queuing=true;controls();msg('An die Warteschlange übergeben …')
      try{
        const result=await request('queue',{send:true,message,stamp:session.stamp,card:attached?.text,image:attached?.image})
        if(!result.queued||!result.ticket)throw Error('Keine Bestätigung. Verlauf prüfen.')
        session.ticket=result.ticket
        session.waiting=(session.waiting||0)+1
        prompt.value='';attached=null;msg('')
      }catch(e){msg(e.message)}
      finally{queuing=false;controls();refresh()}
      return
    }
    sending=new AbortController();controls();msg('Codex wird kontaktiert …')
    let reply,done=false
    try{
      const res=await request('send',{send:true,message,stamp:session.stamp,card:attached?.text,image:attached?.image},sending.signal)
      const reader=res.body.pipeThrough(new TextDecoderStream()).getReader()
      let buf=''
      for(;;){
        const part=await reader.read()
        if(part.done)break
        buf+=part.value
        const lines=buf.split('\n');buf=lines.pop()
        for(const line of lines){
          const e=JSON.parse(line)
          if(e.error)throw Error(e.error)
          if(e.started){
            msg('Codex antwortet'+(e.model?' · '+e.model:'')+' …')
            bubble(log,true,message+(attached?'\n＋ '+attached.title:''))
            reply=bubble(log,false,'')
          }
          if(e.delta)reply.textContent+=e.delta
          if(e.answer)reply.textContent=e.answer
          if(e.done){
            done=true
            addTask(reply.parentElement,reply,attached?.id)
            prompt.value='';attached=null;msg('')
          }
        }
        scroller.scrollTop=scroller.scrollHeight
      }
      if(!done)throw Error('Antwort unterbrochen. Bitte vor erneutem Senden aktualisieren.')
    }catch(e){
      msg(sending.signal.aborted?'Stopp angefordert. Dein Entwurf bleibt erhalten.':e.message)
    }finally{
      sending=null;connected=false;controls()
      if(done)await refresh()
    }
  }
  controls()

  window.addEventListener('studio-connected',()=>{rememberOff(false);read('home')})
  if(!manualOff)read('home')
  else if(new URLSearchParams(location.search).get('chat')==='codex')$('threadTab').click()
  const herbert=$('herbertPanel')
  herbert.innerHTML='<div class="ch-head"><span class="tc-peng"></span><div class="who"><b>Agent - Herbert</b><span>ChatGPT · Nicht verbunden</span></div></div>'+
    '<div class="tc-scroll"><h3>Platz für Herbert</h3><p>Hier antwortet keine KI. Du kannst einen Entwurf kopieren und selbst in ChatGPT senden.</p>'+
    '<details id="hbSettings"><summary>Link zum Öffnen speichern</summary><label>Privater ChatGPT-Link<input type="url" autocomplete="off" id="hbUrl" placeholder="https://chatgpt.com/c/…"></label>'+
    '<p>Nur in diesem Browser gespeichert. Der Link öffnet den Chat und gibt keinen Zugriff auf Nachrichten.</p>'+
    '<div class="tc-row"><button id="hbSave">Link speichern</button><button id="hbClear">Entfernen</button></div></details>'+
    '<label id="hbTarget" for="hbText"></label><textarea rows="7" maxlength="12000" id="hbText" placeholder="Dein Entwurf für Herbert …"></textarea>'+
    '<div class="tc-row"><button id="hbCard">＋ Kartentext</button><button id="hbCopy">Kopieren</button></div>'+
    '<button id="hbOpen" class="tc-main"></button><p role="status" id="hbState"></p></div>'
  const field=$('hbText'),url=$('hbUrl'),name='ai-studios:herbert-link:1'
  const note=s=>{$('hbState').textContent=s}
  const valid=s=>/^https:\/\/chatgpt\.com\/(?:g\/[\w-]+\/)?c\/[a-zA-Z0-9-]{8,100}\/?$/.test(s)
  let href=''
  try{const saved=localStorage.getItem(name);if(valid(saved))href=saved}catch{}
  window.addEventListener('studio-aliases',manual)
  function manual(){
    $('hbOpen').disabled=$('hbCopy').disabled=!field.value.trim()
    $('hbOpen').textContent=href?'Kopieren & '+studioPeople.herbert+' öffnen ↗':'Kopieren & ChatGPT öffnen ↗'
    $('hbTarget').textContent=href?'ChatGPT · Gespeicherter Link':'ChatGPT · Chat manuell wählen'
    $('hbClear').disabled=!href
  }
  $('hbSave').onclick=()=>{
    if(!valid(url.value.trim()))return note('Bitte einen privaten Chat-Link von chatgpt.com/c/… eingeben.')
    try{localStorage.setItem(name,url.value.trim());href=url.value.trim();$('hbSettings').open=false;manual();note('Link lokal gespeichert. Zuordnung bitte in ChatGPT prüfen.')}
    catch{note('Speichern im Browser nicht möglich.')}
  }
  $('hbClear').onclick=()=>{
    try{localStorage.removeItem(name);href='';url.value='';manual();note('Link entfernt.')}
    catch{note('Speicher im Browser prüfen.')}
  }
  $('hbCard').onclick=()=>{
    const card=board.selected()
    if(!card||card.type==='file')return note('Wähle eine Textkarte. Bilder bitte in ChatGPT selbst anhängen.')
    const next=[field.value,card.text||card.title].filter(Boolean).join('\n\n')
    if(next.length>field.maxLength)return note('Der Entwurf ist mit dieser Karte zu lang.')
    field.value=next;manual();note('Kartentext ergänzt. Noch nicht versendet.')
  }
  async function copy(open){
    if(!field.value.trim())return
    try{
      const copied=navigator.clipboard.writeText(field.value)
      if(open)window.open(href||'https://chatgpt.com/','_blank','noopener,noreferrer')
      await copied;note('Kopiert. Bitte im ausgewählten Chat einfügen und dort senden.')
    }catch{field.focus();field.select();note('Mit Strg C kopieren und in ChatGPT einfügen.')}
  }
  $('hbCopy').onclick=()=>copy(false);$('hbOpen').onclick=()=>copy(true)
  url.value=href;field.oninput=()=>{note('');manual()};manual()
})()
