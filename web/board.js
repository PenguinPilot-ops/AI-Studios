// One board editor is shared by the office and the large workspace.
;(() => {
  const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(8)),n=>n.toString(16).padStart(2,'0')).join('')
  const byId = list => new Map(list.map(item=>[item.id,item]))
  const same = (left,right) => JSON.stringify(left) === JSON.stringify(right)
  const valid = value => value && typeof value.rev === 'string' && Array.isArray(value.nodes) && Array.isArray(value.edges)

  // Keep the new file as the starting point. Only apply local changes compared with
  // the revision we actually read. Duplicate conflicting edits and their links.
  function mergeCanvas(base, local, remote) {
    const redirects = new Map()
    const result = {...remote}
    for (const key of ['nodes','edges']) {
      const before = byId(base[key]), mine = byId(local[key]), theirs = byId(remote[key])
      for (const [id,old] of before) {
        if (!mine.has(id) && same(old,theirs.get(id))) {
          if (key === 'nodes' && remote.edges.some(e=>(e.fromNode===id || e.toNode===id) && !same(base.edges.find(b=>b.id===e.id),e))) continue
          theirs.delete(id)
        }
      }
      for (const [id,item] of mine) {
        const old = before.get(id), other = theirs.get(id)
        const remap = key==='edges' && (redirects.has(item.fromNode) || redirects.has(item.toNode))
        if (!remap && (same(item,old) || same(item,other))) continue
        let next = {...item}
        if (remap) {
          next.fromNode = redirects.get(item.fromNode) || item.fromNode
          next.toNode = redirects.get(item.toNode) || item.toNode
        }
        if (other && (remap || !same(old,other))) {
          next.id = uid()
          if (key==='nodes') {
            next.x += next.width+30
            next.y += 24
            redirects.set(id,next.id)
          }
        }
        theirs.set(next.id,next)
      }
      result[key] = [...theirs.values()]
    }
    const ids = byId(result.nodes)
    result.edges = result.edges.filter(e=>ids.has(e.fromNode) && ids.has(e.toNode))
    return result
  }

  function storage({redraw, status, busy, warn}) {
    let base, doc, timer, reading=false, sending=false, dirty=false, conflict=false
    const undo=[], redo=[]
    let board='', switching=false
    const key = () => 'ai-studios:obsidian-canvas-draft:1'+(board==='default'?'':':'+board)
    function url(revision){
      const params=new URLSearchParams()
      if(board!=='default') params.set('board',board)
      if(revision) params.set('since',revision)
      return '/api/graph'+(params.size?'?'+params:'')
    }
    function stash() {
      try {
        if (dirty) sessionStorage.setItem(key(),JSON.stringify({base,doc}))
        else sessionStorage.removeItem(key())
      } catch {
        if (dirty) warn('Entwurf nur im Arbeitsspeicher. Tab geöffnet lassen.')
      }
    }
    const report = (label,state) => status(label,state,undo.length,redo.length,doc?.obsidianUrl)
    function queue() {
      dirty = true
      stash()
      clearTimeout(timer)
      if (conflict) return report('Konflikt','conflict')
      report('Speichert …','pending')
      timer = setTimeout(write, 320)
    }
    function edit(changes,typing=false,continued=false) {
      if (switching) return
      if (!continued) {
        undo.push(doc)
        if (undo.length > 70) undo.shift()
      }
      redo.length = 0
      doc = {...doc,...changes}
      queue()
      if (!typing) redraw()
    }
    function revert(forward=false) {
      if (switching) return
      const [from,to] = forward ? [redo,undo] : [undo,redo]
      if (!from.length) return
      to.push(doc)
      doc = {...from.pop(),rev:base.rev}
      queue()
      redraw()
    }
    function accept(remote, local) {
      base = remote
      doc = local || remote
      undo.length = redo.length = 0
      dirty = conflict = false
      if (local) queue()
      else { stash(); report('Gespeichert','ok') }
      redraw(true)
    }
    async function read(action='') {
      if (!board || switching || reading || sending || (!action && (dirty || busy() || document.hidden))) return
      reading = true
      const start = doc
      try {
        const res = await fetch(url(!action&&base?.rev),{cache:'no-store',signal:AbortSignal.timeout(8000)})
        if (start !== doc || sending || busy()) return
        if (res.status===204) return report('Gespeichert','ok')
        if (!res.ok) throw Error()
        const remote = await res.json()
        if (!valid(remote)) throw Error()
        if (start !== doc || sending || busy()) return
        if (action==='merge') {
          const merged = mergeCanvas(base,doc,remote)
          accept(remote,merged)
        } else if (action==='reload') accept(remote)
        else if (!dirty) {
          if (!doc) return restore(remote)
          const changed = remote.rev !== base?.rev
          if (changed) accept(remote)
          else {
            report('Gespeichert','ok')
            if (action==='refresh') redraw(true)
          }
          if (action==='refresh') warn(changed?'Änderungen aus Obsidian geladen.':'Tafel ist aktuell. Bilder neu geladen.')
        }
      } catch {
        if (conflict) warn('Datei derzeit nicht lesbar. Dein Entwurf bleibt in diesem Tab.')
        else if (!dirty) {
          report('Nicht geladen','error')
          if (action==='refresh') warn('Aktualisieren fehlgeschlagen. Die bisherige Ansicht bleibt erhalten.')
        }
      } finally { reading = false }
    }
    function restore(remote){
      let draft
      try { draft = JSON.parse(sessionStorage.getItem(key())) } catch {}
      if (valid(draft?.doc) && valid(draft.base) && draft.base.obsidianUrl===remote.obsidianUrl) {
        if (draft.base.rev===remote.rev) return accept(remote,draft.doc)
        base=draft.base; doc=draft.doc; dirty=conflict=true
        report('Konflikt','conflict')
        return redraw(true)
      }
      accept(remote)
    }
    async function write() {
      if (!dirty || sending || conflict) return
      clearTimeout(timer)
      const submitted = doc
      sending = true
      report('Speichert …','pending')
      try {
        const body = JSON.stringify({...submitted,rev:base.rev})
        const res = await fetch(url(),{method:'POST',headers:{'Content-Type':'application/json'},body,signal:AbortSignal.timeout(15000)})
        if (res.status===409) {
          conflict = true
          return report('Konflikt','conflict')
        }
        if (!res.ok) throw Error(res.status===413?'Datei zu groß':'Nicht gespeichert')
        const remote = await res.json()
        if (!valid(remote)) throw Error('Nicht gespeichert')
        base = remote
        if (doc===submitted) {
          dirty = false
          doc = remote
          stash()
          report('Gespeichert','ok')
        } else {
          // Carry the latest revision and generated SVG paths into intervening edits.
          const saved = byId(remote.nodes)
          const sent = byId(submitted.nodes)
          doc = {...doc,rev:base.rev,nodes:doc.nodes.map(n=>{
            const file = saved.get(n.id)?.file
            return n.studioStroke && !n.file && file && same(n.studioStroke,sent.get(n.id)?.studioStroke) ? {...n,file} : n
          })}
          queue()
        }
      } catch (error) {
        report(error.message==='Datei zu groß'?error.message:'Nicht gespeichert','error')
        warn('Entwurf in diesem Tab. Unten auf den Speicherstatus klicken, um es erneut zu versuchen.')
      } finally { sending = false }
    }
    async function refreshFromDisk() {
      // Wait for in-flight requests. Never discard an edit to force a reload.
      while (reading || sending) await new Promise(resolve=>setTimeout(resolve,40))
      if (busy() || conflict) return
      if (dirty) await write()
      if (!dirty && !busy() && !conflict) await read('refresh')
    }
    async function flush(){
      while (sending || reading) await new Promise(resolve=>setTimeout(resolve,30))
      if (dirty && !conflict) await write()
      return !conflict && !dirty && !sending
    }
    async function change(next, beforeAccept){
      if (switching || board===next) return board===next
      switching=true
      try {
        if (board && !await flush()) return false
        const p=next==='default'?'':'?board='+encodeURIComponent(next)
        const r=await fetch('/api/graph'+p,{cache:'no-store',signal:AbortSignal.timeout(8000)})
        if (!r.ok) throw Error()
        const remote=await r.json()
        if (!valid(remote)) throw Error()
        beforeAccept()
        board=next
        restore(remote)
        return true
      } catch {
        if (!board) report('Nicht geladen','error')
        warn('Tafel konnte nicht geladen werden. Die bisherige Ansicht bleibt erhalten.')
        return false
      } finally {switching=false}
    }
    function download() {
      const {rev,obsidianUrl,...canvas} = doc
      const link = document.createElement('a')
      link.href = URL.createObjectURL(new Blob([JSON.stringify(canvas,null,2)],{type:'application/json'}))
      link.download='Workflow-Entwurf.canvas'
      link.click()
      setTimeout(()=>URL.revokeObjectURL(link.href),3000)
    }
    document.addEventListener('visibilitychange',()=>{
      if (document.hidden) write()
      else read()
    })
    window.addEventListener('beforeunload',event=>{
      if (!dirty && !busy()) return
      event.preventDefault()
      event.returnValue = true
    })
    setInterval(read,3000)
    return {
      get doc(){return doc}, get board(){return board}, get conflict(){return conflict},
      sync:()=>dirty ? write() : read(), edit, revert, read, download, refreshFromDisk, flush, change
    }
  }

  window.createStudioEditor = (root,names,glyph) => {
    const find = selector => root.querySelector(selector)
    const button = id => find('[data-do="'+id+'"]')
    const view = find('.wf-surface'), plane = find('.wf-plane'), lines = find('.wf-edges')
    const empty = find('.wf-empty'), actions = find('.wf-actions'), info = find('.wf-info')
    const boardSelect=find('#boardSelect'), boardPrev=find('#boardPrev'), boardNext=find('#boardNext')
    let boards=[], current='', changing=false, loadingBoards=false
    const file = find('[type=file]'), picker = find('[type=color]'), width = find('[type=range]')
    const task = /^\s*[-*+]\s+\[([ xX])\]\s?/
    // Beta 1.1 uses checkbox state for task colours. Leave archived Alpha as drawn.
    const usesTaskColors = () => db.board==='bugs'||db.board==='beta'
    const taskColor = done => done?'#50dc91':'#f05b6d'
    const presets = ['#ffcb87','#ff8379','#ffab61','#ffd272','#68efd2','#63bbff','#ad95ff']
    const color = (value,fallback='#63bbff') => /^#[0-9a-f]{6}$/i.test(value) ? value : /^[1-6]$/.test(value) ? presets[value] : fallback
    const kind = n => n.type==='text' ? n.studioKind || (task.test(n.text)?'task':'box') : n.type
    const svg = (tag,attrs={}) => {
      const el = document.createElementNS('http://www.w3.org/2000/svg',tag)
      for (const [key,value] of Object.entries(attrs)) el.setAttribute(key,value)
      return el
    }
    let zoom=1, x=0, y=0, lastSize, autoFit=true, tool='select', ink=presets[0]
    let initialized=false, focusId=null, viewTimer
    let selected, link, drag, editing, notice, space=false, uploading=0, lastTap
    let picked=new Set(),relink,readonly=false,snap=false,magnet=false
    const tools=window.workflowTools
    let nodes=new Map(), elements=new Map(), edges=new Map()
    let delivery=new Map(),deliveryOnline=false
    const labels={queued:'Wartet auf Übernahme',working:'In Arbeit',done:'Erledigt',blocked:'Rückfrage',stopped:'Gestoppt',failed:'Fehler',unknown:'Abschluss offen'}
    function showAssignment(b,n){
      const manual=n.studioRecipient==='herbert',j=delivery.get(n.id)
      const message=manual?'Übergabe offen':!deliveryOnline?'Status offen':j?labels[j.state]||'Status offen':'Nicht gestartet'
      b.dataset.state=manual?'manual':deliveryOnline?j?.state||'draft':'unknown'
      b.querySelector('span').textContent=message
      b.title=manual?'Auftrag für '+studioPeople.herbert+' kopieren':'Auftrag öffnen · '+message
    }
    window.addEventListener('studio-handoffs',e=>{
      deliveryOnline=Array.isArray(e.detail)
      if (deliveryOnline) delivery=new Map(e.detail.map(j=>[j.cardId,j]))
      for (const b of plane.querySelectorAll('.wf-owner')){
        const n=nodes.get(b.closest('[data-node]').dataset.node)
        if(n)showAssignment(b,n)
      }
    })
    // Load the visible part of a large canvas first, including cards just outside
    // the camera. Reuse an already decoded picture when editing nearby cards.
    const pictures=new IntersectionObserver(entries=>{
      for (const {target:img,isIntersecting} of entries) {
        if (!img.isConnected || !isIntersecting || !img.dataset.src) continue
        if (!img.hasAttribute('src')) img.src=img.dataset.src
        pictures.unobserve(img)
      }
    },{root:view,rootMargin:'120px'})
    const db = storage({redraw,status,busy:()=>!!(editing || drag || uploading),warn})
    function controls(){
      const index=boards.findIndex(b=>b.id===current)
      boardSelect.disabled=changing||!boards.length
      boardPrev.disabled=changing||index<1
      boardNext.disabled=changing||index<0||index>=boards.length-1
      if(current) boardSelect.value=current
      boardSelect.setAttribute('aria-busy',String(changing))
    }
    async function switchBoard(next){
      if (changing||next===current||!boards.some(b=>b.id===next)) return
      if (db.conflict || drag || uploading) {controls(); return warn('Bitte zuerst die aktuelle Aktion oder den Speicherkonflikt abschließen.')}
      commit()
      closeMenus()
      changing=true
      controls()
      const sections=[view,find('.wf-tools'),find('.wf-actions'),find('.wf-zoom')]
      sections.forEach(el=>el.inert=true)
      try {
        const ok=await db.change(next,()=>{
          if (db.doc) remember()
          clearTimeout(viewTimer)
          initialized=false; autoFit=true; focusId=null; selected=link=null; picked.clear();lastSize=lastTap=null
          mode('select')
        })
        if(ok){
          current=next
          try {localStorage.setItem('ai-studios:active-canvas:1',next)} catch {}
        } else if (db.conflict) warn('Speicherkonflikt zuerst lösen. Die Tafel bleibt geöffnet.')
      } finally {
        changing=false
        sections.forEach(el=>el.inert=false)
        controls()
      }
    }
    async function loadBoards(){
      if (changing || loadingBoards) return
      loadingBoards=true
      try {
        const r=await fetch('/api/boards',{cache:'no-store',signal:AbortSignal.timeout(5000)})
        let registry
        if([403,404,405].includes(r.status)) registry={boards:[{id:'default',name:'AI Studios'}],active:'default'}
        else if(r.ok) registry=await r.json()
        if (!Array.isArray(registry?.boards)||!registry.boards.length) throw Error()
        boards=registry.boards.filter(b=>typeof b.id==='string'&&b.id&&typeof b.name==='string'&&b.name)
        if (!boards.length) throw Error()
        let saved
        try {saved=localStorage.getItem('ai-studios:active-canvas:1')} catch {}
        const query=new URLSearchParams(location.search)
        const linked=boards.find(b=>b.id===query.get('tafel'))
        const next=linked||boards.find(b=>b.id===saved)||boards.find(b=>b.id===registry.active)||boards[0]
        boardSelect.replaceChildren(...boards.map(b=>new Option(b.name,b.id)))
        boardSelect.value=next.id
        await switchBoard(next.id)
        if (linked && current===linked.id) {
          document.getElementById('workspace')?.click()
          const targetId=query.get('karte')
          if (nodes.has(targetId)) fit(targetId)
          else if (targetId) warn('Diese Karte gibt es auf der Tafel nicht mehr.')
        }
      } catch {
        warn('Tafeln konnten nicht geladen werden. Klicke auf Aktualisieren, um es erneut zu versuchen.')
      } finally {loadingBoards=false}
    }
    boardSelect.addEventListener('change',()=>switchBoard(boardSelect.value))
    boardPrev.addEventListener('click',()=>switchBoard(boards[boards.findIndex(b=>b.id===current)-1]?.id))
    boardNext.addEventListener('click',()=>switchBoard(boards[boards.findIndex(b=>b.id===current)+1]?.id))
    const point = (a,b) => [(a-x)/zoom,(b-y)/zoom].map(Math.round)
    const center = () => point(view.clientWidth/2,view.clientHeight/2)
    const pos = ev => {
      const rect = view.getBoundingClientRect()
      return [ev.clientX-rect.left,ev.clientY-rect.top]
    }
    const target = () => nodes.get(selected) || db.doc?.edges.find(e=>e.id===selected)
    function status(text,state,past,future,url) {
      const flag = button('sync')
      flag.textContent = text
      flag.title = state==='conflict'?'Datei wurde geändert. Entwurf prüfen':text+' · Erneut prüfen'
      flag.dataset.state = state
      button('undo').disabled = !past
      button('redo').disabled = !future
      const vault = find('.wf-vault')
      vault.hidden = !/^obsidian:\/\/open\?/i.test(url)
      if (!vault.hidden) vault.href=url
      // The local file endpoint only serves images referenced by the saved canvas.
      if (state==='ok' && pendingFiles.size) {
        pendingFiles.clear()
        plane.querySelectorAll('img[data-src]:not([src])').forEach(image=>pictures.observe(image))
      }
      if (state==='conflict' && !root.querySelector('dialog[open]')) find('.wf-conflict').showModal()
    }
    function warn(message) {
      clearTimeout(notice)
      info.hidden = false
      info.textContent = message
      notice = setTimeout(()=>{info.hidden=true},3800)
    }
    // Keep only the camera position in this browser. Never persist view state in the shared canvas.
    const cameraKey=()=> 'ai-studios:camera:2:'+(db.doc.obsidianUrl||location.pathname)
    function remember() {
      if (!db.doc || !initialized || !view.clientWidth || !view.clientHeight) return
      try {
        localStorage.setItem(cameraKey(),JSON.stringify({center:center(),zoom,fit:autoFit,focusId}))
      } catch {}
    }
    window.addEventListener('pagehide',remember)
    function transform() {
      plane.style.transform = 'translate('+x+'px,'+y+'px) scale('+zoom+')'
      const step=24*2**(-Math.floor(Math.log2(zoom)))*zoom
      view.style.backgroundSize=step+'px '+step+'px,100% 100%'
      view.style.backgroundPosition=x+'px '+y+'px,center'
      view.style.setProperty('--wf-zoom',zoom)
      view.classList.toggle('wf-overview',zoom<.56)
      button('reset').textContent = (zoom<.01?'<1':Math.round(zoom*100))+' %'
      clearTimeout(viewTimer)
      viewTimer=setTimeout(remember,250)
    }
    function scale(factor, a=view.clientWidth/2,b=view.clientHeight/2) {
      autoFit = false
      const next = Math.max(.000001,Math.min(16,zoom*factor))
      x=a-(a-x)*next/zoom
      y=b-(b-y)*next/zoom
      zoom=next
      transform()
    }
    function fit(id=null) {
      autoFit = true
      const w=view.clientWidth,h=view.clientHeight
      focusId=nodes.has(id)?id:null
      let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity
      for (const n of focusId?[nodes.get(focusId)]:nodes.values()) {
        left=Math.min(left,n.x); top=Math.min(top,n.y)
        right=Math.max(right,n.x+n.width); bottom=Math.max(bottom,n.y+n.height)
      }
      if (!nodes.size) left=top=right=bottom=0
      zoom=Math.min(1.15,Math.max(1,w-34)/Math.max(1,right-left),Math.max(1,h-25)/Math.max(1,bottom-top))
      if (!nodes.size) zoom=1
      x=(w-(left+right)*zoom)/2
      y=(h-(top+bottom)*zoom)/2
      transform()
    }
    function initialView() {
      initialized=true
      let saved
      try {saved=JSON.parse(localStorage.getItem(cameraKey()))} catch {}
      if (saved?.fit && (!saved.focusId||nodes.has(saved.focusId))) return fit(saved.focusId)
      if (!saved?.fit && Array.isArray(saved?.center) && saved.center.length===2 && saved.center.every(Number.isFinite) &&
          Number.isFinite(saved.zoom) && saved.zoom>0 && saved.zoom<=16) {
        zoom=saved.zoom
        x=view.clientWidth/2-saved.center[0]*zoom
        y=view.clientHeight/2-saved.center[1]*zoom
        autoFit=false
        return transform()
      }
      // Prefer the existing character reference group on the studio board. Other vaults
      // start on their own content, with a readable detail rather than a tiny diagram.
      const reference=nodes.get('1340ce689fed2b15')
      if (reference?.type==='group') return fit(reference.id)
      fit()
      if (zoom<.35) {
        const approval=[...nodes.values()].reverse().find(n=>/^\s*admin\W*confirm/i.test(n.text))
        const source=approval && db.doc.edges.find(e=>e.toNode===approval.id)?.fromNode
        fit(source||db.doc.nodes.find(n=>n.type==='text')?.id)
      }
    }
    function resize() {
      const size=[view.clientWidth,view.clientHeight]
      if (!size[0] || !size[1]) return
      if (!initialized && db.doc) initialView()
      else if (autoFit || !lastSize) fit(focusId)
      else {
        x+=(size[0]-lastSize[0])/2
        y+=(size[1]-lastSize[1])/2
        transform()
      }
      lastSize=size
    }
    const patch = (item,fields,typing=false,continued=false) => {
      const key = nodes.has(item.id)?'nodes':'edges'
      db.edit({[key]:db.doc[key].map(old=>old.id===item.id ? {...old,...fields} : old)},typing,continued)
    }
    function place(el,n) {
      Object.assign(el.style,{left:n.x+'px',top:n.y+'px',width:n.width+'px',height:n.height+'px'})
    }
    function card(n,previous) {
      const el = document.createElement('div')
      const type = kind(n)
      el.className='wf-card'
      el.dataset.node=n.id
      if(n.studioLocked)el.classList.add('wf-locked')
      el.dataset.kind=type
      el.style.setProperty('--tone',color(n.color,type==='note'?'#ffd272':type==='bubble'?'#ad95ff':type==='task'?'#68efd2':presets[0]))
      place(el,n)
      const content = document.createElement('div')
      content.className = 'wf-content'
      el.append(content)
      if (n.studioStroke) {
        const s=n.studioStroke, dims=n.studioViewBox||[n.width,n.height]
        el.dataset.kind='stroke'
        const picture = svg('svg',{width:'100%',height:'100%',viewBox:'0 0 '+dims.join(' '),preserveAspectRatio:'none'})
        const poly = svg('polyline',{points:s.points.join(' ')+' '+s.points.at(-1),stroke:color(s.color),'stroke-width':s.width,'stroke-linecap':'round','stroke-linejoin':'round',fill:'none'})
        const hit = poly.cloneNode()
        hit.setAttribute('stroke','transparent')
        hit.setAttribute('stroke-width',Math.max(14,s.width))
        hit.setAttribute('pointer-events','stroke')
        picture.append(poly,hit)
        content.append(picture)
      } else if (n.studioFolder||n.type==='link'||n.type==='file'&&!/\.(png|jpe?g|gif|webp)$/i.test(n.file)) {
        window.studioMedia.render(content,n)
      } else if (n.type==='file') {
        const src=window.studioBrowser?window.studioImage(n.file):'/api/files/'+String(n.file||'').split('/').map(encodeURIComponent).join('/')
        const image = previous?.dataset.src===src ? previous : new Image()
        image.draggable=false
        const caption=String(n.studioCaption||'').trim()
        image.alt=caption || n.file.split('/').at(-1)
        if (/\.(png|jpe?g|gif|webp)$/i.test(n.file)) {
          image.dataset.src=src
          if (!pendingFiles.has(n.file)&&!image.hasAttribute('src')) pictures.observe(image)
          content.append(image)
          if (caption) {
            const text=document.createElement('div')
            text.className='wf-text'
            const [heading,...lines]=caption.split(/\r?\n/)
            const title=document.createElement('b')
            title.textContent=heading
            text.append(title)
            if (lines.length) {
              const details=document.createElement('span')
              details.textContent=lines.join('\n')
              text.append(details)
            }
            text.title=caption
            content.classList.add('wf-captioned')
            content.append(text)
          }
        } else content.textContent = image.alt
      } else {
        const text = document.createElement('div')
        text.className='wf-text'
        const raw=n.type==='group'?n.label:n.type==='link'?n.url:n.text
        if (type==='task') {
          const checked = task.exec(n.text)?.[1]?.toLowerCase()==='x'
          if (usesTaskColors()) el.style.setProperty('--tone',taskColor(checked))
          const check=document.createElement('button')
          check.className='wf-check'
          check.setAttribute('aria-pressed',String(checked))
          check.title=checked?'Wieder öffnen':'Abhaken'
          check.setAttribute('aria-label',check.title)
          check.innerHTML=glyph(checked?'task':'box')
          check.disabled=readonly
          check.onclick=()=>{
            if(readonly)return
            picked.clear()
            selected=n.id
            patch(n,{text:'- ['+(checked?' ':'x')+'] '+n.text.replace(task,''),...(usesTaskColors()?{color:taskColor(!checked)}:{})})
          }
          content.append(check)
          if (checked) el.classList.add('wf-done')
        }
        if (type==='group' && !raw) el.classList.add('wf-unlabelled')
        const value = (type==='task'?n.text.replace(task,''):raw) || (Object.hasOwn(names,type)?names[type]:'')
        const [title,...body] = String(value).replace(/^#{1,6}[ \t]+/,'').split(/\r?\n/)
        const heading = document.createElement('b')
        function displayLine(line){
          const ref=/^\[\[([^\[\]|]+\.canvas)(?:\|([^\[\]]+))?\]\]$/i.exec(line.trim())
          const dest=ref&&boards.find(b=>b.name+'.canvas'===ref[1])
          if (!dest) return document.createTextNode(line)
          const b=document.createElement('button')
          b.type='button'
          b.className='wf-board-link'
          b.textContent=ref[2]||dest.name
          b.title='Tafel öffnen: '+dest.name
          b.onclick=e=>{e.stopPropagation();switchBoard(dest.id)}
          return b
        }
        const rich=n.type==='text'&&!String(value).includes('[[')
        if(rich)window.studioFormat.render(heading,String(value).split(/\r?\n/,1)[0],n)
        else heading.append(displayLine(title))
        text.append(heading)
        if (body.length) {
          const description = document.createElement('span')
          if(rich)window.studioFormat.render(description,body.join('\n'),n)
          else body.forEach((line,i)=>{
            if (i) description.append('\n')
            description.append(displayLine(i===0?line.trimStart():line))
          })
          text.append(description)
        }
        text.title = [title,...body].join('\n')
        content.append(text)
        if(type==='task'&&['codex','herbert'].includes(n.studioRecipient)){
          const owner=document.createElement('button')
          owner.className='wf-owner'
          const manual=n.studioRecipient==='herbert'
          owner.innerHTML='<i class="'+(manual?'herbert':'codex')+'"></i>Agent - '+(manual?studioPeople.herbert:studioPeople.codex)+'<span></span>'
          showAssignment(owner,n)
          owner.onclick=()=>window.openStudioAssignment?.(n.id)
          content.classList.add('wf-assigned')
          content.append(owner)
        }
      }
      const handle = document.createElement('i')
      handle.className='wf-resize'
      handle.title='Größe ändern'
      el.append(handle)
      return el
    }
    const mid = n => [n.x+n.width/2,n.y+n.height/2]
    function anchor(n,side,other) {
      const [a,b]=mid(n), [u,v]=mid(other)
      const dx=u-a,dy=v-b
      if (!['top','right','bottom','left'].includes(side))
        side=Math.abs(dx)*n.height>Math.abs(dy)*n.width ? (dx>0?'right':'left') : (dy>0?'bottom':'top')
      const [i,j]={top:[0,-1],bottom:[0,1],left:[-1,0],right:[1,0]}[side]
      return [a+i*n.width/2,b+j*n.height/2,i,j]
    }
    function path(group,edge,override) {
      const a=override?.get(edge.fromNode)||nodes.get(edge.fromNode)
      const b=override?.get(edge.toNode)||nodes.get(edge.toNode)
      if (!a || !b) return
      const [x1,y1,i,j]=anchor(a,edge.fromSide,b), [x2,y2,k,l]=anchor(b,edge.toSide,a)
      const d=Math.min(170,Math.hypot(x2-x1,y2-y1)*.43)
      const curve='M'+x1+' '+y1+' C'+[x1+d*i,y1+d*j,x2+d*k,y2+d*l,x2,y2].join(' ')
      const arrow=(a,b,u,v)=>'M'+a+' '+b+' l'+[12*u+5*v,12*v-5*u,-10*v,10*u].join(' ')+'z'
      const [line,hit,tip,label]=group.children
      line.setAttribute('d',curve)
      hit.setAttribute('d',curve)
      tip.setAttribute('d',(edge.fromEnd==='arrow'?arrow(x1,y1,i,j):'')+(edge.toEnd!=='none'?arrow(x2,y2,k,l):''))
      if (label) {
        label.setAttribute('x',(x1+x2)/2+(i+k)*d*.375)
        label.setAttribute('y',(y1+y2)/2+(j+l)*d*.375-6)
      }
    }
    function connection(edge) {
      const group = svg('g',{'data-edge':edge.id})
      group.style.color=color(edge.color,'#a5a8ff')
      group.append(svg('path',{stroke:'currentColor','stroke-width':2.8,fill:'none'}),
        svg('path',{stroke:'transparent','stroke-width':16,fill:'none','pointer-events':'stroke','vector-effect':'non-scaling-stroke'}),
        svg('path',{fill:'currentColor'}))
      if (edge.label) {
        const label=svg('text',{'text-anchor':'middle',fill:'currentColor'})
        label.textContent=edge.label
        group.append(label)
      }
      path(group,edge)
      return group
    }
    function redraw(external=false) {
      const doc=db.doc
      nodes=byId(doc.nodes)
      pictures.disconnect()
      const old=external?new Map():new Map(elements)
      elements.clear()
      edges.clear()
      lines.replaceChildren()
      plane.replaceChildren(lines)
      for (const e of doc.edges) {
        const el=connection(e)
        lines.append(el)
        edges.set(e.id,el)
      }
      for (const n of doc.nodes) {
        const el=card(n,old.get(n.id)?.querySelector('img'))
        elements.set(n.id,el)
        plane.append(el)
      }
      for(const id of picked)if(!nodes.has(id))picked.delete(id)
      if(!target())selected=[...picked].at(-1)
      if (external && !nodes.has(link)) link=null
      select(selected,picked.has(selected))
      if (external && (!initialized || autoFit)) resize()
    }
    const chosen=()=>[...picked].map(id=>nodes.get(id)).filter(Boolean)
    const contains=(box,n)=>n.x>=box.x&&n.y>=box.y&&n.x+n.width<=box.x+box.width&&n.y+n.height<=box.y+box.height
    function expanded(){
      const groups=chosen().filter(n=>n.type==='group')
      return db.doc.nodes.filter(n=>picked.has(n.id)||groups.some(g=>contains(g,n)))
    }
    function choose(ids){
      picked=new Set(ids)
      select([...picked].at(-1),true)
    }
    function select(id,keep=false) {
      selected=id
      if(!keep)picked.clear()
      if(nodes.has(id))picked.add(id)
      for (const el of plane.querySelectorAll('.wf-picked')) el.classList.remove('wf-picked')
      const item=target()
      for(const key of picked)elements.get(key)?.classList.add('wf-picked')
      edges.get(id)?.classList.add('wf-picked')
      const tone=item&&kind(item)==='task'&&usesTaskColors()?taskColor(task.exec(item.text)?.[1]?.toLowerCase()==='x'):
        color(item?.studioStroke?.color||item?.color,item ? getComputedStyle(elements.get(id)||view).getPropertyValue('--tone').trim()||ink : ink)
      picker.value=tone
      button('color').style.setProperty('--chip',tone)
      actions.hidden=!item || tool!=='select'||readonly
      const many=picked.size>1,edge=edges.has(id),isGroup=item?.type==='group'
      actions.querySelector('.wf-total').textContent=many?picked.size+' gewählt':''
      button('edit').hidden=many||item?.type==='file'||!!item?.studioFolder
      button('copy').hidden=edge
      button('align').hidden=!many
      button('group').hidden=!many
      button('ungroup').hidden=many||!isGroup
      button('direction').hidden=button('jump').hidden=!edge
      button('pin').hidden=button('fitSelection').hidden=edge
      const locked=chosen().some(n=>n.studioLocked)
      const pin=button('pin')
      pin.querySelector('span').textContent=locked?'Entsperren':'Sperren'
      pin.title=pin.querySelector('span').textContent
      pin.setAttribute('aria-label',pin.title)
      button('source').hidden=many||!!item?.studioStroke||!(item?.type==='file'||item?.studioFolder||item?.type==='link')
      button('convert').hidden=many||item?.type!=='text'||!!item?.studioFolder||kind(item||{})==='task'
      empty.hidden=readonly||nodes.size>0 || !db.doc || tool!=='select' || !!drag
    }
    function mode(next) {
      link=relink=null
      tool=next
      view.dataset.tool=next
      for (const id of ['select','mark','connect','line','brush']) button(id).setAttribute('aria-pressed',String(id===tool))
      select(next==='select'?selected:null,next==='select')
      clearTimeout(notice)
      info.hidden=true
      if (next==='connect') warn('Startkarte und Zielkarte wählen')
    }
    function setInk(value,thickness=false) {
      if(readonly)return
      if (!thickness) ink=value
      if(picked.size>1)return db.edit({nodes:db.doc.nodes.map(n=>{
        if(!picked.has(n.id)||kind(n)==='task'&&usesTaskColors())return n
        if(n.studioStroke)return {...n,studioStroke:{...n.studioStroke,...(thickness?{width:+width.value}:{color:value})},file:undefined}
        return thickness?n:{...n,color:value}
      })})
      const item=target()
      if (item?.studioStroke) {
        const stroke={...item.studioStroke,...(thickness?{width:+width.value}:{color:value})}
        patch(item,{studioStroke:stroke,file:undefined})
      } else if (item && !thickness && kind(item)==='task' && usesTaskColors()) {
        select(selected)
        warn('Aufgaben wechseln beim Abhaken von Rot auf Grün.')
      } else if (item && !thickness) patch(item,{color:value})
      else select(selected)
    }
    // Persist pauses in longer edits while keeping one undo step per edit.
    // Leave the textarea and the native selection in place until the user finishes.
    function saveText() {
      if (!editing) return
      const {item,input,field,last,changed}=editing
      if (input.value===last) return
      const prefix=kind(item)==='task' ? (item.text.match(task)?.[0] || '- [ ] ') : ''
      editing.last=input.value
      editing.changed=true
      patch(item,{[field]:prefix+input.value},true,changed)
    }
    function commit(cancel=false) {
      if (!editing) return
      clearTimeout(editing.timer)
      if (!cancel) saveText()
      const {item,input,changed,cleanup}=editing
      editing=null
      cleanup?.()
      input.onblur=null
      input.remove()
      elements.get(item.id)?.classList.remove('wf-editing')
      if (changed) cancel ? db.revert() : redraw()
    }
    function editText(added=false) {
      if(readonly||picked.size>1||target()?.studioFolder)return
      const item=target()
      if (!item || item.type==='file' || editing) return
      const field=item.type==='link'?'url':item.type==='text'?'text':'label'
      const initial=kind(item)==='task'?item.text.replace(task,''):String(item[field]||'')
      const input=document.createElement('textarea')
      input.className='wf-input'
      input.placeholder='Text eingeben …'
      input.setAttribute('aria-label',field==='url'?'Link':'Text bearbeiten')
      input.value=initial
      editing={item,input,field,last:initial,changed:added}
      input.oninput=()=>{
        clearTimeout(editing.timer)
        editing.timer=setTimeout(saveText,450)
      }
      const el=elements.get(item.id)
      const rect=el?.getBoundingClientRect(), area=view.getBoundingClientRect()
      if (el && zoom>=.7 && item.width>=130 && item.height>=60 && rect.x>=area.x && rect.y>=area.y && rect.right<=area.right && rect.bottom<=area.bottom) {
        el.classList.add('wf-editing')
        el.append(input)
      } else {
        input.classList.add('wf-floating')
        root.append(input)
      }
      if(item.type==='text')editing.cleanup=window.studioFormat.attach({root,input,item,commit,onStyle:fields=>{
        if(!editing)return
        patch(item,fields,true,editing.changed)
        editing.changed=true
      }})
      input.onblur=e=>{if(!e.relatedTarget?.closest('.wf-format'))commit()}
      input.onkeydown=e=>{
        if (e.isComposing) return
        if (e.key==='Escape'||(e.key==='Enter'&&!e.shiftKey)) {
          e.preventDefault()
          commit(e.key==='Escape')
          view.focus({preventScroll:true})
        }
      }
      input.focus({preventScroll:true})
      input.select()
    }
    function add(item) {
      if (nodes.size>=10000) return warn('Maximal 10.000 Karten pro Datei.')
      mode('select')
      selected=item.id
      db.edit({nodes:[...db.doc.nodes,item]})
      return item.id
    }
    function insert(type,at) {
      if (!at && zoom<.65) scale(1/zoom)
      const [a,b]=at||center()
      const [w,h]={box:[230,115],bubble:[220,100],task:[225,80],note:[180,145]}[type]
      const n={id:uid(),type:'text',x:Math.round(a-w/2),y:Math.round(b-h/2)-14,width:w,height:h,studioKind:type,text:type==='task'?'- [ ] ':''}
      if (type==='task' && usesTaskColors()) n.color=taskColor(false)
      else if (ink!==presets[0]) n.color=ink
      if (!at) {
        let offset=0
        while ([...nodes.values()].some(old=>Math.abs(old.x-n.x)<16 && Math.abs(old.y-n.y)<16)) {
          n.x+=26; n.y+=26; offset+=26
        }
        x-=offset*zoom; y-=offset*zoom
        transform()
      }
      add(n)
      if (selected===n.id) editText(true)
    }
    function remove(){
      if(!selected)return
      const gone=new Set([...picked,selected])
      select(null)
      db.edit({nodes:db.doc.nodes.filter(n=>!gone.has(n.id)),edges:db.doc.edges.filter(e=>!gone.has(e.id)&&!gone.has(e.fromNode)&&!gone.has(e.toNode))})
    }
    function revise(cards){
      const changed=byId(cards)
      db.edit({nodes:db.doc.nodes.map(n=>changed.get(n.id)||n)})
    }
    function duplicate(cards,dx=36,dy=36){
      if(!cards.length)return
      const ids=new Map(cards.map(n=>[n.id,uid()]))
      const extra=db.doc.edges.filter(e=>ids.has(e.fromNode)&&ids.has(e.toNode)).map(e=>({...e,id:uid(),fromNode:ids.get(e.fromNode),toNode:ids.get(e.toNode)}))
      if(nodes.size+cards.length>10000||extra.length+edges.size>30000)return warn('Nicht genug Platz zum Duplizieren.')
      const copies=cards.map(n=>({...n,x:n.x+dx,y:n.y+dy,id:ids.get(n.id)}))
      const keys=[...picked].map(k=>ids.get(k)).filter(Boolean)
      db.edit({nodes:[...db.doc.nodes,...copies],edges:[...db.doc.edges,...extra]})
      choose(keys)
    }
    function frame(){
      const list=chosen()
      if(!list.length)return warn('Wähle zuerst Karten aus.')
      const box=tools.bounds(list,28)
      autoFit=false
      zoom=Math.min(2,view.clientWidth/box.width,Math.max(1,view.clientHeight-58)/box.height)
      x=view.clientWidth/2-(box.x+box.width/2)*zoom
      y=(view.clientHeight+48)/2-(box.y+box.height/2)*zoom
      transform()
    }
    function mediaCard(item,[a,b]=center()){
      if(readonly||changing||!item)return false
      return add({...item,id:uid(),x:Math.round(a-item.width/2),y:Math.round(b-item.height/2)})
    }
    function mediaDialog(mode){
      const card=target(),board=db.board
      window.studioMedia.open({card,mode,warn,insert:item=>board===db.board&&mediaCard(item),
        replace(item){
          const n=nodes.get(card.id)
          if(readonly||changing||board!==db.board||!n||JSON.stringify(n)!==JSON.stringify(card))return false
          const {x,y,id,width,height,color,studioLocked}=n
          revise([{...item,x,y,id,width,height,color:color||item.color,studioLocked}])
          return true
        }})
    }
    function connect(a,b) {
      if (a===b || !nodes.has(a) || !nodes.has(b)) return
      const edge={id:uid(),fromNode:a,toNode:b,color:ink}
      mode('select')
      selected=edge.id
      db.edit({edges:[...db.doc.edges,edge]})
    }
    const pointers=new Map(), pendingFiles=new Set()
    const distance = ([a,b],[u,v]) => Math.hypot(u-a,v-b)
    const pinch = () => {
      const [a,b]=[...pointers.values()]
      return {type:'pinch',at:[(a[0]+b[0])/2,(a[1]+b[1])/2],gap:Math.max(distance(a,b),1)}
    }
    function finishStroke(points) {
      const weight=+width.value, pad=weight+2
      let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity
      for (const [a,b] of points) {
        minX=Math.min(minX,a);minY=Math.min(minY,b)
        maxX=Math.max(maxX,a);maxY=Math.max(maxY,b)
      }
      const left=minX-pad,top=minY-pad,w=maxX-left+pad,h=maxY-top+pad
      const stroke={color:ink,width:weight,points:points.map(([a,b])=>[a-left,b-top])}
      const item={id:uid(),type:'file',x:left,y:top,width:w,height:h,studioViewBox:[w,h],studioStroke:stroke}
      db.edit({nodes:[...db.doc.nodes,item]})
    }
    view.onpointerdown = e=>{
      if (changing || !db.doc || e.button>1 || e.target.closest('button,textarea,a')) return
      commit()
      view.focus({preventScroll:true})
      const start=pos(e), id=e.target.closest('[data-node]')?.dataset.node
      pointers.set(e.pointerId,start)
      view.setPointerCapture(e.pointerId)
      if (pointers.size>1) {
        drag?.preview?.remove()
        redraw()
        drag=pinch()
        return
      }
      const base={start,at:point(...start)}
      if (space || e.button===1) drag={...base,type:'pan',x,y}
      else if(tool==='mark'||e.shiftKey&&!id&&tool==='select'){
        const preview=document.createElement('div')
        preview.className='wf-marquee'
        plane.append(preview)
        drag={...base,type:'mark',preview,before:e.shiftKey?[...picked]:[]}
      } else if(relink){
        const {edge,port}=relink
        if(!id||edge[port==='from'?'toNode':'fromNode']===id)return warn('Eine andere Karte auswählen')
        relink=null;info.hidden=true
        patch(edge,{[port+'Node']:id,[port+'Side']:undefined})
      } else if(e.shiftKey&&id&&tool==='select'){
        if(picked.has(id))picked.delete(id)
        else picked.add(id)
        choose(picked)
      } else if(readonly){
        if(!picked.has(id))select(id)
        drag={...base,type:'pan',x,y}
      }
      else if (tool==='brush'||tool==='line') {
        const preview=svg('polyline',{fill:'none',stroke:ink,'stroke-width':width.value,'stroke-linecap':'round','stroke-linejoin':'round'})
        lines.append(preview)
        drag={...base,type:tool,preview,points:[base.at]}
      } else if (tool==='connect' && id) {
        const from=link||id, n=nodes.get(from)
        const preview=svg('line',{x1:mid(n)[0],y1:mid(n)[1],stroke:ink,'stroke-width':3,'stroke-dasharray':'7 5','pointer-events':'none'})
        lines.append(preview)
        drag={...base,type:'connect',from,id,preview}
        select(from)
      } else if (id) {
        const type=e.target.closest('.wf-resize')?'resize':'move'
        select(id,picked.has(id)&&type!=='resize')
        const n=nodes.get(id),batch=type==='resize'?[n]:expanded()
        if(batch.some(n=>n.studioLocked))drag={...base,type:'locked',n}
        else {
          const ids=new Set(batch.map(n=>n.id))
          drag={...base,type,n,batch,clone:e.altKey&&type==='move',other:magnet?db.doc.nodes.filter(n=>!ids.has(n.id)):[]}
        }
      } else {
        const edge=e.target.closest('[data-edge]')?.dataset.edge
        if (tool==='select') select(edge)
        drag={...base,type:'pan',x,y,edge}
      }
    }
    view.onpointermove = e=>{
      if (!drag || !pointers.has(e.pointerId)) return
      const cursor=pos(e)
      pointers.set(e.pointerId,cursor)
      if (drag.type==='pinch') {
        if (pointers.size<2) return
        const next=pinch()
        x+=next.at[0]-drag.at[0];y+=next.at[1]-drag.at[1]
        scale(next.gap/drag.gap,...next.at)
        drag=next
        return
      }
      const p=point(...cursor),d=drag
      const [a,b]=p, dx=a-d.at[0],dy=b-d.at[1]
      if (distance(cursor,d.start)>3) d.moved=true
      if (d.type==='brush'||d.type==='line') {
        if (d.type==='line') d.points[1]=p
        else if (d.points.length<20000 && distance(p,d.points.at(-1))>=1) d.points.push(p)
        d.preview.setAttribute('points',d.points.join(' '))
        return
      }
      if (!d.moved) return
      if (d.type==='connect') {
        d.preview.setAttribute('x2',a)
        d.preview.setAttribute('y2',b)
      } else if (d.type==='pan') {
        autoFit=false
        x=d.x+cursor[0]-d.start[0]
        y=d.y+cursor[1]-d.start[1]
        transform()
      } else if(d.type==='mark'){
        const box={x:Math.min(d.at[0],a),y:Math.min(d.at[1],b),width:Math.abs(dx),height:Math.abs(dy)}
        place(d.preview,box)
        choose([...d.before,...db.doc.nodes.filter(n=>contains(box,n)).map(n=>n.id)])
      } else if(d.type!=='locked'){
        const n=d.n
        const [u,v]=tools.move(n,dx,dy,d.other,snap,magnet,zoom)
        d.changes=byId(d.type==='move'?d.batch.map(item=>({...item,x:item.x+u,y:item.y+v})):
          [{...n,width:Math.max(30,n.width+dx),height:Math.max(24,n.height+dy)}])
        for(const next of d.changes.values())place(elements.get(next.id),next)
        for(const edge of db.doc.edges)if(d.changes.has(edge.fromNode)||d.changes.has(edge.toNode))path(edges.get(edge.id),edge,d.changes)
      }
    }
    function release(e) {
      if (!pointers.delete(e.pointerId) || !drag) return
      const d=drag
      if (d.type==='pinch' && pointers.size) return
      drag=null
      d.preview?.remove()
      if (e.type!=='pointerup') return redraw()
      if(d.type==='mark'){
        if(!d.moved)choose(d.before)
        mode('select')
        return
      }
      if(readonly)return
      if(d.changes){
        const next=[...d.changes.values()]
        return d.clone?duplicate(next,0,0):revise(next)
      }
      if(d.type==='locked'&&d.moved)return warn('Position gesperrt')
      if (d.type==='line'||d.type==='brush') return finishStroke(d.points)
      if (d.type==='connect') {
        const to=d.moved?document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-node]')?.dataset.node:d.id
        if (to && to!==d.from) connect(d.from,to)
        else {link=d.from;warn('Jetzt die Zielkarte wählen')}
        return
      }
      if (d.moved || d.type==='pinch'||tool!=='select'||space) return
      const id=d.n?.id||d.edge
      if (lastTap && e.timeStamp-lastTap.time<390 && lastTap.id===id && distance(d.start,lastTap.at)<10) {
        lastTap=null
        if (id) editText()
        else insert('box',d.at)
      } else lastTap={time:e.timeStamp,at:d.start,id}
    }
    view.onpointercancel=view.onpointerup=view.onlostpointercapture=release
    view.addEventListener('wheel',e=>{
      if (e.target.closest('textarea')) return
      e.preventDefault()
      if (!drag) scale(Math.exp(-Math.max(-1,Math.min(1,e.deltaY*(e.deltaMode ? .08 : .0017)))),...pos(e))
    },{passive:false})

    async function upload(files,at=center()) {
      if (readonly || changing || !db.doc || !files.length) return null
      let offset=0, inserted=null
      for (const blob of files) {
        if(!blob.type.startsWith('image/')){
          uploading++
          try{
            inserted=mediaCard(await window.studioMedia.upload(blob),at.map(x=>x+offset))
            offset+=32
          }catch(e){warn(e.message)}
          finally{uploading--}
          continue
        }
        if (!/^image\/(?:png|jpeg|webp|gif)$/.test(blob.type)||blob.size>10*1024*1024) {
          warn('PNG, JPEG, GIF oder WebP bis 10 MiB wählen.')
          continue
        }
        uploading++
        try {
          const image=await createImageBitmap(blob)
          const ratio=Math.min(1,320/image.width,220/image.height)
          const w=Math.max(1,Math.round(image.width*ratio)),h=Math.max(1,Math.round(image.height*ratio))
          image.close()
          const res=await fetch('/api/images',{method:'POST',body:blob,signal:AbortSignal.timeout(20000)})
          if (!res.ok) throw Error()
          const {file}=await res.json()
          pendingFiles.add(file)
          commit()
          inserted=add({id:uid(),type:'file',file,x:Math.round(at[0]-w/2)+offset,y:Math.round(at[1]-h/2)+offset,width:w,height:h})||null
          offset+=28
        } catch { warn('Das Bild konnte nicht eingefügt werden.') }
        finally {uploading--}
      }
      return inserted
    }
    file.onchange = ()=>{upload([...file.files]);file.value=''}
    document.addEventListener('paste',e=>{
      if (editing || document.querySelector('dialog[open]') || e.target.closest('input,textarea,[contenteditable]')) return
      const files=[...e.clipboardData.files].filter(blob=>blob.type.startsWith('image/'))
      if (!files.length) return
      e.preventDefault()
      upload(files)
    })
    view.ondragover=e=>{e.preventDefault();view.classList.add('wf-drop')}
    view.ondragleave=()=>view.classList.remove('wf-drop')
    view.ondrop=e=>{
      e.preventDefault()
      view.classList.remove('wf-drop')
      upload([...e.dataTransfer.files],point(...pos(e)))
    }

    function closeMenus() {
      root.querySelectorAll('.wf-menu').forEach(menu=>{menu.hidden=true})
    }
    // Expose detached card summaries only. All writes still use the same local undo,
    // draft and conflict handling as direct edits on the board.
    function summary(n) {
      if (!n) return null
      const file=n.file
      let value=n.text || n.studioCaption || n.url || n.label
      if (!value && n.type==='file') {
        const source=db.doc.edges.find(e=>e.toNode===n.id && nodes.get(e.fromNode)?.text)
        value=n.studioStroke?'Zeichnung':nodes.get(source?.fromNode)?.text || file?.split('/').at(-1)
      }
      const title=String(value||names[kind(n)]||'Gruppe').replace(task,'').replace(/^#{1,6}\s*/,'').trim().split(/\r?\n/)[0]
      return {id:n.id,title,type:n.type,...(file?{file}:{}),...(n.text?{text:n.text}:{})}
    }
    function focus(id) {
      if (!nodes.has(id)||drag) return false
      commit()
      closeMenus()
      mode('select')
      fit(id)
      select(id)
      view.focus({preventScroll:true})
      return true
    }
    function addTask(text,sourceId,recipient) {
      if(readonly){warn('Der Lesemodus ist aktiv.');return null}
      const fail=reason=>{warn(reason);return null}
      if (changing||!db.doc||drag||db.conflict) return fail('Speicherstatus der Tafel prüfen.')
      if (typeof text!=='string'||!text.trim()) return fail('Aufgabentext fehlt.')
      if (nodes.size>=10000||db.doc.edges.length>=30000) return fail('Kein Platz für weitere Aufgaben.')
      commit()
      const source=nodes.get(sourceId)
      if (sourceId!=null&&!source) return fail('Die gewählte Karte existiert nicht mehr.')
      const [cx,cy]=source ? mid(source) : center()
      const body=text.trim().replace(task,'')
      const lines=body.split(/\r?\n/).reduce((count,line)=>count+Math.max(1,Math.ceil(line.length/32)),0)
      const n={id:uid(),type:'text',studioKind:'task',text:'- [ ] '+body,color:usesTaskColors()?taskColor(false):'#68efd2',
        width:390,height:Math.min(450,Math.max(90,lines*24+52)),x:Math.round(cx-195),y:Math.round(source?source.y+source.height+65:cy-45)}
      if(['codex','herbert'].includes(recipient)){
        n.studioRecipient=recipient
        n.height+=64
      }
      // Avoid covering any existing content, including grouped cards.
      const startX=n.x
      for (let i=0;i<1000;i++) {
        const collision=db.doc.nodes.find(o=>n.x<o.x+o.width+20 && o.x<n.x+n.width+20 &&
          n.y<o.y+o.height+20 && o.y<n.y+n.height+20)
        if (!collision) break
        if (i===999) return fail('Kein freier Platz in der Nähe.')
        if (i%2===0) n.x=collision.x+collision.width+40
        else {n.x=startX;n.y=collision.y+collision.height+60}
      }
      const edges=source?[...db.doc.edges,{id:uid(),fromNode:sourceId,toNode:n.id,fromSide:'bottom',toSide:'top',color:n.color}]:db.doc.edges
      db.edit({nodes:[...db.doc.nodes,n],edges})
      focus(n.id)
      return n.id
    }
    const api={
      search(query=''){
        const q=String(query).toLocaleLowerCase().trim()
        return (db.doc?.nodes||[]).map(summary).filter(n=>!q || [n.title,n.text,n.file].some(value=>value?.toLocaleLowerCase().includes(q))).map(({id,title})=>({id,title}))
      },
      focus,
      selected:()=>summary(nodes.get(selected)),
      addTask,
      save:()=>db.flush(),
      assignment(id){
        const n=nodes.get(id)
        if(!n||kind(n)!=='task'||!n.studioRecipient)return null
        return {id,recipient:n.studioRecipient,task:n.text.replace(task,''),closed:task.exec(n.text)?.[1]?.toLowerCase()==='x'}
      },
      async addImage(blob){
        if (!db.doc||db.conflict||drag||!blob) return null
        const id=await upload([blob])
        if (id) focus(id)
        return id
      }
    }
    function command(id) {
      if (changing) return
      if (id==='refresh') {
        if (!current) return loadBoards()
        if (db.conflict) return find('.wf-conflict').showModal()
        if (drag || uploading) return warn('Bitte zuerst die aktuelle Aktion abschließen.')
        commit()
        closeMenus()
        const refresh=button('refresh')
        refresh.disabled=true
        refresh.setAttribute('aria-busy','true')
        return db.refreshFromDisk().finally(()=>{
          refresh.disabled=false
          refresh.removeAttribute('aria-busy')
        })
      }
      if (id==='close') return find('dialog[open]')?.close()
      if (id==='help') return find('.wf-help').showModal()
      if (id==='sync') return db.conflict?find('.wf-conflict').showModal():db.sync()
      if (!db.doc) return warn('Die Tafel ist noch nicht geladen.')
      if(readonly&&!['tools','zoomPicked','readonly','fitSelection','export','select','mark','all','fit','reset','minus','plus','download','reload','merge','chat'].includes(id))return warn('Lesemodus in „Ansicht“ ausschalten')
      const menu=find('[data-menu="'+id+'"]')
      if (menu) {
        const open=menu.hidden
        closeMenus()
        menu.hidden=!open
        if (id==='color' && target()?.studioStroke) {
          width.value=target().studioStroke.width
          find('output').textContent=width.value+' px'
        }
        return
      }
      closeMenus()
      if (id==='download') return db.download()
      if (id==='merge'||id==='reload') {
        if (id==='reload' && !confirm('Alle ungespeicherten Änderungen in diesem Tab verwerfen?')) return
        find('.wf-conflict').close()
        return db.read(id)
      }
      view.focus({preventScroll:true})
      if (['brush','line','connect','select','mark'].includes(id)) return mode(id===tool?'select':id)
      if(id==='all'){mode('select');return choose(nodes.keys())}
      if(id==='text')return target()?.type==='text'&&!target().studioFolder&&picked.size===1?editText():insert('box')
      if(id==='fitSelection'||id==='zoomPicked')return frame()
      if(id==='snap'||id==='magnet'||id==='readonly'){
        const on=id==='snap'?(snap=!snap):id==='magnet'?(magnet=!magnet):(readonly=!readonly)
        button(id).setAttribute('aria-pressed',String(on))
        if(id==='readonly'){
          mode('select')
          root.classList.toggle('wf-readonly',on)
          redraw()
          warn(on?'Lesemodus aktiv · Ansicht → Nur lesen':'Bearbeitung aktiv')
        }
        return
      }
      if(id==='export'){
        const [a,b]=point(0,0)
        return tools.exportPNG({doc:db.doc,elements,edges,selection:expanded(),view:{x:a,y:b,width:view.clientWidth/zoom,height:view.clientHeight/zoom},warn})
      }
      if(id.startsWith('media-'))return mediaDialog(id.slice(6))
      if(id==='source'||id==='convert')return mediaDialog(id==='source'?'replace':'convert')
      if(id==='pin'&&picked.size){
        const cards=chosen(),lock=!cards.some(n=>n.studioLocked)
        return revise(cards.map(n=>({...n,studioLocked:lock})))
      }
      if(id.startsWith('align-')&&picked.size>1){
        const cards=chosen()
        if(cards.some(n=>n.studioLocked))return warn('Zuerst die Position entsperren')
        return revise(tools.align(cards,id.slice(6)))
      }
      if(id==='group'||id==='newGroup'){
        const [a,b]=center()
        const box=picked.size?tools.bounds(chosen(),36):{x:a-220,y:b-140,width:440,height:280}
        if(picked.size){box.y-=40;box.height+=40}
        if(add({...box,id:uid(),type:'group',label:'Gruppe',color:ink}))editText(true)
        return
      }
      if(id==='ungroup'&&target()?.type==='group'&&picked.size===1)return remove()
      if(edges.has(selected)){
        const edge=target()
        if(id==='jump')return focus(edge.toNode)
        if(id.startsWith('dir-'))return patch(edge,{fromEnd:['dir-back','dir-both'].includes(id)?'arrow':'none',toEnd:['dir-next','dir-both'].includes(id)?'arrow':'none'})
        if(id.startsWith('port-')){relink={edge,port:id.slice(5)};return warn('Neue Karte anklicken · Esc bricht ab')}
      }
      if (id==='image') return file.click()
      if (Object.hasOwn(names,id)) return insert(id)
      if (id==='edit') return editText()
      if (id==='remove') return remove()
      if(id==='copy'&&picked.size)return duplicate(expanded())
      if (id==='undo'||id==='redo') db.revert(id==='redo')
      if (id==='minus'||id==='plus'||id==='reset') scale(id==='reset'?1/zoom:id==='plus'?1.25:.8)
      if (id==='fit') fit()
    }
    root.addEventListener('click',e=>{
      const el=e.target.closest('button')
      if (!el) return
      const id=el.dataset.do
      if (id && id!=='expand') command(id)
      if (el.dataset.ink) {
        setInk(el.dataset.ink)
        closeMenus()
        view.focus({preventScroll:true})
      }
    })
    picker.onchange=()=>setInk(picker.value)
    width.oninput=()=>{find('output').textContent=width.value+' px'}
    width.onchange=()=>setInk(ink,true)
    document.addEventListener('pointerdown',e=>{
      if (!e.target.closest('.wf-menu,[data-do=add],[data-do=color],[data-do=align],[data-do=direction],[data-do=tools]')) closeMenus()
    })
    root.addEventListener('keydown',e=>{
      if (changing || editing || drag || !db.doc || e.target.closest('input,textarea,select,dialog')) return
      const key=e.key.toLowerCase(), mod=e.ctrlKey||e.metaKey
      if (key==='escape') {
        if (tool!=='select'||find('.wf-menu:not([hidden])')) e.preventDefault()
        closeMenus()
        mode('select')
        select(null)
        view.focus({preventScroll:true})
        return
      }
      if (key===' ' && e.target===view) {e.preventDefault();space=true;return}
      if (key==='enter' && e.target!==view) return
      const bindings=mod ? {a:'all',g:e.shiftKey?'ungroup':'group',z:e.shiftKey?'redo':'undo',y:'redo',d:'copy'} : {
        enter:'edit',delete:'remove',backspace:'remove',m:'mark',p:'brush',l:'line',c:'connect',v:'select',f:e.shiftKey?'fitSelection':'fit','+':'plus','-':'minus'
      }
      if (Object.hasOwn(bindings,key)) {e.preventDefault();command(bindings[key])}
    })
    document.addEventListener('keyup',e=>{if(e.key===' ')space=false})
    window.addEventListener('blur',()=>{space=false})
    new ResizeObserver(resize).observe(view)
    mode('select')
    controls()
    loadBoards()
    return {resize,commit,api}
  }
})()
