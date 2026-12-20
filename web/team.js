;(() => {
  const key = 'ai-studios.team.v1'
  let state = { archived: {}, needs: [] }
  try {
    const saved = JSON.parse(localStorage.getItem(key))
    if (saved?.archived && Array.isArray(saved.needs)) state = saved
  } catch {}
  const el = (tag, cls, text) => {
    const node = document.createElement(tag)
    if (cls) node.className = cls
    if (text != null) node.textContent = text
    return node
  }
  function button(label, fn, cls) {
    const b = el('button',cls,label)
    b.type = 'button'
    b.onclick = fn
    return b
  }
  // Archiving is a per-browser view preference, scoped to one end event.
  const finished = e => e?.type === 'end' && ['done','stopped','failed'].includes(e.state)
  window.isArchived = id => {
    if (!Object.hasOwn(state.archived,id)) return false
    const e = latest(id)
    if (e?.at && finished(e) && state.archived[id] === e.at) return true
    delete state.archived[id]
    return false
  }
  const style = el('style')
  style.textContent = `
    #studio-team{background:#15172e;border:1px solid #525684;color:#f2f2ff;width:min(635px,95vw);max-height:88dvh;box-sizing:border-box;padding:0;border-radius:20px;box-shadow:0 24px 80px #050719bb;font:15px/1.45 "Segoe UI",sans-serif;text-align:left;overflow:auto;overflow-wrap:anywhere}
    #studio-team::backdrop{background:#060618bb;backdrop-filter:blur(4px)}
    #studio-team .tm-head{display:flex;align-items:center;gap:14px;padding:18px 22px;background:linear-gradient(110deg,#352f68,#202243);border-bottom:1px solid #46466f}
    #studio-team .tm-heading{font-size:21px;font-weight:720;letter-spacing:-.03em}
    #studio-team canvas{display:block;width:45px;height:45px;flex-shrink:0;image-rendering:pixelated;background:#13152f;border-radius:9px}
    #studio-team .tm-head canvas{width:54px;height:54px;border:1px solid #8478d2}
    #studio-team .tm-body{padding:16px 21px 22px}
    #studio-team .tm-muted{color:#babdd9;font-size:13px;font-weight:400;line-height:1.55}
    #studio-team .tm-controls{display:flex;align-items:center;justify-content:space-between;margin:16px 0 10px;gap:10px;flex-wrap:wrap}
    #studio-team button{cursor:pointer;line-height:1.4;padding:8px 11px;background:#34365d;color:#e8e7ff;border:0;border-radius:8px;font-size:13px;font-weight:600;white-space:normal}
    #studio-team button:hover{background:#454879}
    #studio-team button:focus-visible{outline:2px solid #ffd585;outline-offset:2px}
    #studio-team .tm-close{margin-left:auto;font-size:21px;line-height:1}
    #studio-team .tm-primary{background:#b4a1ff;color:#15122e}
    #studio-team .tm-primary:hover{background:#ccbeff}
    #studio-team .tm-card{display:flex;align-items:center;gap:12px;padding:13px;margin:6px 0;background:#202340;border:1px solid #303457;border-radius:12px}
    #studio-team .tm-text{flex:1;min-width:0}
    #studio-team .tm-name{font-weight:650;display:flex;align-items:center;gap:7px;flex-wrap:wrap}
    #studio-team .tm-state{font-size:12px;color:#c4c6de;font-weight:500}
    #studio-team .tm-ok{color:#61e5c4}
    #studio-team .tm-need{color:#ffd289}
    #studio-team .tm-task{font-size:14px;margin:3px 0}
    #studio-team .tm-result{margin:8px 0 3px;padding:8px 10px;border-left:2px solid #61e5c4;background:#171c35;color:#cff7eb;font-size:14px;white-space:pre-wrap}
    #studio-team .tm-jobs .tm-actions{margin-top:10px}
    #studio-team .tm-jobs{margin:0 0 16px}
    #studio-team .tm-jobs .tm-task{white-space:pre-wrap}
    #studio-team button:disabled{opacity:.55;cursor:wait}
    #studio-team form{padding:14px;background:#222541;border:1px solid #58558b;border-radius:12px;margin:8px 0}
    #studio-team label{display:block;font-size:14px}
    #studio-team input,#studio-team textarea{display:block;box-sizing:border-box;border:1px solid #4d527b;border-radius:7px;width:100%;margin:5px 0 10px;padding:10px;background:#13152d;color:#f2f2ff;font:14px "Segoe UI",sans-serif;resize:vertical}
    #studio-team input::placeholder,#studio-team textarea::placeholder{color:#a7a9c2}
    #studio-team .tm-request{display:block}
    #studio-team .tm-actions{display:flex;gap:8px;flex-wrap:wrap}
    #studio-team details{margin-top:10px}
    #studio-team summary{cursor:pointer;color:#bbb5ff;font-size:14px;font-weight:600;padding:6px 0}
    #studio-team .tm-notice{margin:8px 0;color:#ffca80;font-size:13px}
    @media(max-width:520px){#studio-team .tm-card{gap:9px;flex-wrap:wrap}#studio-team .tm-text{min-width:62%}#studio-team .tm-head,#studio-team .tm-body{padding:13px}#studio-team .tm-card>button{margin-left:auto}}
  `
  document.head.append(style)
  let dialog
  window.openTeam = () => {
    if (dialog?.open) return
    dialog = el('dialog')
    dialog.id = 'studio-team'
    dialog.setAttribute('aria-label','Aufträge und Team')
    const head = el('div','tm-head'), icon = el('canvas'), title = el('div')
    avatar(icon,'leitung')
    title.append(el('div','tm-heading','Aufträge und Team'),el('div','tm-muted','AI Studios · Einsatzplanung'))
    head.append(icon,title,button('×',()=>dialog.close(),'tm-close'))
    head.lastChild.setAttribute('aria-label','Schließen')
    const body = el('div','tm-body'), roster = el('div'), needs = el('div'), notice = el('div','tm-notice')
    notice.setAttribute('role','status')
    function save() {
      try { localStorage.setItem(key,JSON.stringify(state)); notice.textContent = '' }
      catch { notice.textContent = 'Der Browser konnte die Änderung nur vorübergehend übernehmen.' }
    }
    function copyButton(text) {
      return button('Auftrag kopieren',async event => {
        const b = event.currentTarget
        try { await navigator.clipboard.writeText(text.value); b.textContent = 'Kopiert ✓' }
        catch { text.hidden = false; text.focus(); text.select(); b.textContent = 'Text markiert · manuell kopieren' }
      },'tm-primary')
    }
    function drawNeeds() {
      needs.replaceChildren()
      if (!state.needs.length) return
      needs.append(el('b','', 'Lokale Entwürfe · '+state.needs.length))
      for (const need of state.needs) {
        const card = el('div','tm-card tm-request'), draft = el('textarea'), actions = el('div','tm-actions')
        draft.readOnly = true
        draft.rows = 4
        draft.setAttribute('aria-label','Auftrag für Codex')
        draft.value = 'Starte für AI Studios einen Agenten für '+need.role+'. Aufgabe: '+need.task+' Bitte zeige Beginn, konkrete Arbeitsschritte und Abschluss im Studio-Feed und prüfe das Ergebnis.'
        actions.append(button('Als Auftrag bearbeiten',()=>{
          role.value = need.role
          task.value = need.task
          form.hidden = false
          role.focus()
        }),copyButton(draft),button('Entwurf entfernen',()=>{
          state.needs = state.needs.filter(n=>n!==need)
          save()
          drawNeeds()
        }))
        card.append(el('b','tm-name',need.role),el('div','tm-state tm-need','Nur im Browser gespeichert'),draft,actions)
        needs.append(card)
      }
    }
    const controls = el('div','tm-controls'), count = el('b'), form = el('form')
    const jobs = el('div','tm-jobs'), backlog = el('b','','Auftragsliste'), queueNotice = el('div','tm-notice')
    queueNotice.setAttribute('role','status')
    let revision = 0, lastQueue, writing = false
    const statusLabels = {queued:'Vorgemerkt',working:'In Arbeit',done:'Erledigt',cancelled:'Zurückgezogen',stopped:'Gestoppt',blocked:'Rückfrage',failed:'Fehler',unknown:'Abschluss offen'}
    function drawJobs(list) {
      const signature = JSON.stringify(list)
      if (lastQueue===signature) return
      lastQueue = signature
      const open = list.filter(j=>['queued','working'].includes(j.state))
      const past = list.filter(j=>!open.includes(j))
      backlog.textContent = 'Aufträge · '+open.length+' offen'
      jobs.replaceChildren()
      if (!open.length) jobs.append(el('div','tm-muted','Zurzeit gibt es keine offenen Aufträge.'))
      const finishedJobs = el('details')
      finishedJobs.append(el('summary','','Abgeschlossene Aufträge · '+past.length))
      const byTime = (a,b) => new Date(b.updated||b.created)-new Date(a.updated||a.created)
      for (const j of [...open.sort(byTime),...past.sort(byTime)]) {
        const card = el('div','tm-card tm-request'), title = el('div','tm-name','#'+j.id+' · '+j.role)
        const color = j.state==='queued'?'tm-need':['working','done'].includes(j.state)?'tm-ok':''
        title.append(el('span','tm-state '+color,j.cardId&&j.state==='queued'?'Wartet auf Übernahme':statusLabels[j.state]||'Status unbekannt'))
        card.append(title,el('div','tm-task',j.task))
        const t = new Date(j.updated||j.created)
        const stamp = !isNaN(t)?t.toLocaleString('de-AT',{timeZone:'Europe/Vienna',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})+' Wien':''
        card.append(el('div','tm-muted',[j.owner && ('Übernommen von '+j.owner),stamp].filter(Boolean).join(' · ')))
        if (j.result) card.append(el('div','tm-result','Ergebnis · '+j.result))
        if (j.cardId) {
          card.append(button('Auftrag öffnen',()=>window.openStudioAssignment(j.cardId),'tm-primary'))
        }else if (j.state==='queued') {
          const prompt = el('textarea'), actions = el('div','tm-actions')
          prompt.readOnly = true
          prompt.hidden = true
          prompt.setAttribute('aria-label','Auftrag für Codex')
          prompt.value = 'Bitte übernimm Studio-Auftrag #'+j.id+' für AI Studios. Nutze jobs-cli.mjs, um den Auftrag zu prüfen, die Übernahme zu melden und das Ergebnis zu dokumentieren. Zeige die Arbeitsschritte im Studio-Feed.'
          const cancel = button('Zurückziehen',async()=>{
            cancel.disabled = true
            await queue({action:'cancel',id:j.id})
            cancel.disabled = false
          })
          actions.append(copyButton(prompt),cancel)
          card.append(prompt,actions)
        }
        ;(open.includes(j)?jobs:finishedJobs).append(card)
      }
      if (past.length) jobs.append(finishedJobs)
    }
    async function queue(change) {
      if (writing) return false
      const rev = ++revision
      if (change) writing = true
      try {
        const req = change ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(change)} : {cache:'no-store'}
        const response = await fetch('/api/jobs',{...req,signal:AbortSignal.timeout(8000)})
        const body = await response.json()
        if (rev!==revision) return false
        if (!response.ok || !Array.isArray(body.jobs)) {
          queueNotice.textContent = body.error || 'Aufträge konnten nicht abgerufen werden.'
          return false
        }
        drawJobs(body.jobs)
        if (change) {
          notice.textContent = change.action==='cancel'?'Auftrag zurückgezogen.':'Vorgemerkt. Kopiere den Auftrag und sende ihn im Codex-Chat.'
          window.dispatchEvent(new CustomEvent('studio-jobs',{detail:{jobs:body.jobs}}))
        }
        queueNotice.textContent = ''
        return true
      } catch {
        if (rev===revision) queueNotice.textContent = 'Auftragsliste nicht erreichbar. Bitte vor einem erneuten Versuch den gespeicherten Stand prüfen.'
        return false
      } finally {
        if (change) writing = false
      }
    }
    const reload = () => queue()
    const roleLabel = el('label','','Rolle'), taskLabel = el('label','','Aufgabe')
    const role = el('input'), task = el('textarea')
    role.placeholder = 'z. B. Grafikdesign'
    task.placeholder = 'Was soll der Agent erstellen oder prüfen?'
    role.required = task.required = true
    role.maxLength = 32; task.maxLength = 450; task.rows = 3
    roleLabel.append(role); taskLabel.append(task)
    const add = button('＋ Auftrag anlegen',()=>{ form.hidden = false;role.focus() },'tm-primary')
    controls.append(backlog,add)
    const submit = el('button','tm-primary','In Warteschlange aufnehmen')
    submit.type = 'submit'
    const formButtons = el('div','tm-actions')
    formButtons.append(submit,button('Abbrechen',()=>{form.hidden = true;add.focus()}))
    form.append(roleLabel,taskLabel,el('div','tm-muted','Nur kurze Projektangaben. Keine privaten Inhalte oder Zugangsdaten.'),formButtons)
    form.hidden = true
    form.onsubmit = async ev => {
      ev.preventDefault()
      if (!role.value.trim() || role.value.trim().length>32 || !task.value.trim() || task.value.trim().length>450) {
        queueNotice.textContent = 'Bitte gib eine Rolle mit bis zu 32 und eine Aufgabe mit bis zu 450 Zeichen ein.'
        return
      }
      submit.disabled = true
      if (await queue({action:'create',role:role.value.trim(),task:task.value.trim()})) {
        form.reset();form.hidden = true
        jobs.querySelector('button')?.focus()
      }
      submit.disabled = false
    }
    const archive = el('details'), summary = el('summary'), history = el('div')
    archive.append(summary,history)
    let signature
    function drawRoster() {
      const members = [...new Set([...team('codex'),...Object.keys(state.archived)])]
      const rows = members.filter(id=>id!=='codex'&&id!=='herbert'&&latest(id)).map(id=>{
        const e = latest(id)
        return {id,e,active:live(e),hidden:window.isArchived(id)}
      })
      const next = JSON.stringify(rows)
      if (next === signature) return
      signature = next
      const hidden = rows.filter(m=>m.hidden).length
      count.textContent = 'Projektteam · '+(rows.length-hidden)
      summary.textContent = 'Archivierte Einsätze · '+hidden
      archive.hidden = !hidden
      roster.replaceChildren()
      history.replaceChildren()
      if (!rows.length) roster.append(el('div','tm-muted','Noch keine Einsätze gemeldet.'))
      for (const {id,e,active,hidden} of rows) {
        const card = el('div','tm-card'), portrait = el('canvas'), text = el('div','tm-text')
        avatar(portrait,id)
        const status = stateLabel(e)
        const line = el('div','tm-name',name(id))
        line.append(el('span',active?'tm-state tm-ok':'tm-state','· '+status))
        const time = e.at ? new Date(e.at).toLocaleString('de-AT',{timeZone:'Europe/Vienna',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})+' Wien' : 'Zeit unbekannt'
        text.append(line,el('div','tm-task',e.task),el('div','tm-muted',time))
        card.append(portrait,text)
        if (finished(e)) card.append(button(hidden?'Zurückholen':'Archivieren',()=>{
          if (hidden) delete state.archived[id]
          else if (latest(id)?.at===e.at) state.archived[id] = e.at
          save();refresh();drawRoster()
        }))
        ;(hidden?history:roster).append(card)
      }
    }
    body.append(el('div','tm-muted','Aufträge aus dem Projektchat kannst du hier prüfen und stoppen. Manuell vorgemerkte Aufträge übergibst du selbst.'),controls,form,notice,queueNotice,jobs,needs,count,roster,archive)
    dialog.append(head,body)
    document.body.append(dialog)
    drawRoster()
    drawNeeds()
    dialog.showModal()
    reload()
    window.addEventListener('studio-jobs',reload)
    const timer = setInterval(drawRoster,1800)
    const poll = setInterval(()=>{if(!document.hidden&&!writing) reload()},10000)
    dialog.onclose = e => { clearInterval(timer);clearInterval(poll);window.removeEventListener('studio-jobs',reload);e.target.remove() }
  }
})()

