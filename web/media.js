// AI Studios 1.1 • local media, note sections and explicit external links.
;(()=>{
  const labels={note:'Notiz aus Tresor',file:'Medien oder PDF',web:'Webseite',folder:'Ordner',base:'Bases-Ansicht'}
  const types={...labels,audio:'Audio',pdf:'PDF',image:'Bild'}
  const accept={note:'.md',file:'.png,.jpg,.jpeg,.gif,.webp,.pdf,.mp3,.m4a,.ogg,.wav',base:'.base'}
  const leaf=file=>String(file).split('/').pop()
  function kind(card){
    if(card?.type==='link')return 'web'
    if(card?.studioFolder)return 'folder'
    const ext=card?.file?.split('.').pop()?.toLowerCase()
    if(ext==='md')return 'note'
    if(ext==='base')return 'base'
    if(ext==='pdf')return 'pdf'
    if(['wav','ogg','m4a','mp3'].includes(ext))return 'audio'
    return 'file'
  }
  function safeLink(raw){
    try {
      const url=new URL(raw)
      if(url.protocol==='https:'&&url.hostname&&!url.username&&!url.password&&url.href.length<=2048)return url
    }catch{}
  }
  const el=(parent,tag,cls='',text)=>{
    const item=document.createElement(tag)
    if(cls)item.className=cls
    if(text!=null)item.textContent=text
    parent.append(item)
    return item
  }
  function button(parent,title,fn,cls){
    const b=el(parent,'button',cls,title)
    b.type='button'
    b.onclick=e=>{e.stopPropagation();fn()}
    return b
  }
  async function request(data,file){
    const r=await fetch('/api/media'+(file?'?upload='+encodeURIComponent(file.name):''),{
      method:'POST',headers:{'Content-Type':file?'application/octet-stream':'application/json'},
      body:file||JSON.stringify(data),signal:AbortSignal.timeout(30000)
    })
    if(!r.ok){
      const result=await r.json().catch(()=>({}))
      throw Error(result.error||'Datei konnte nicht geöffnet werden.')
    }
    return data?.action==='read'?r.blob():r.json()
  }
  function toNode({file,kind},subpath){
    if(kind==='folder')return {type:'text',studioKind:'box',studioFolder:file,text:'Ordner · '+file,width:320,height:148,color:'#ffcb87'}
    const item={type:'file',file,width:340,height:174,color:kind==='note'?'#68efd2':'#bc99ff'}
    if(subpath)item.subpath=subpath
    if(kind==='image')item.height=230
    return item
  }
  async function upload(file){
    if(!file?.name||file.size>24*1024*1024)throw Error('Medien bis 24 MiB wählen.')
    return toNode(await request(null,file))
  }
  function modal(title){
    const dialog=el(document.body,'dialog','wm-dialog')
    dialog.setAttribute('aria-label',title)
    const head=el(dialog,'header')
    el(head,'h2','',title)
    const close=button(head,'×',()=>dialog.close(),'wm-close')
    close.setAttribute('aria-label','Schließen')
    const form=el(dialog,'fieldset')
    const alert=el(dialog,'div','wm-error')
    alert.setAttribute('role','alert')
    dialog.onclose=()=>dialog.remove()
    dialog.showModal()
    const run=async fn=>{
      if(form.disabled)return
      alert.textContent=''
      form.disabled=close.disabled=true
      dialog.oncancel=e=>e.preventDefault()
      try {await fn()}catch(err){
        alert.textContent=err.name==='TypeError'?'Lokaler Mediendienst nicht erreichbar.':err.message
      }finally{
        form.disabled=close.disabled=false
        dialog.oncancel=null
      }
    }
    return {dialog,form,run,alert}
  }
  function open({card,insert,replace,warn,mode='add'}){
    const convert=mode==='convert',changing=convert||mode==='replace'
    const {dialog,form,run,alert}=modal(convert?'Als Notiz speichern':changing?'Quelle austauschen':'Inhalt einfügen')
    async function apply(item){
      if(!dialog.open)return
      const result=await (changing?replace:insert)(item)
      if(result===false||result===null)throw Error('Karte konnte nicht eingefügt werden. Bitte Tafel prüfen.')
      dialog.close()
    }
    if(convert){
      if(!card?.text?.trim()){dialog.close();return warn?.('Wähle zuerst eine Textkarte.')}
      const label=el(form,'label','','Name der Notiz')
      const name=el(label,'input')
      name.value=card.text.trim().split('\n')[0].replace(/^#+\s*/,'').replace(/[\\/:<>?"|*]/g,'').slice(0,100)
      name.maxLength=160
      el(form,'p','','Die neue Markdown-Datei liegt in „Notizen“ im Workflow. Die Karte verweist anschließend auf diese Datei. Bestehende Dateien bleiben erhalten.')
      el(form,'pre','wm-preview',card.text)
      button(form,'Notiz speichern',()=>run(async()=>{
        const doc=await request({action:'convert',name:name.value,text:card.text})
        await apply(toNode(doc))
      }),'wm-primary')
      name.focus();name.select()
      return
    }
    const category=el(form,'select','wm-category')
    category.setAttribute('aria-label','Art des Inhalts')
    for(const [id,title] of Object.entries(labels))category.add(new Option(title,id))
    const initial=changing?kind(card):mode
    category.value=Object.hasOwn(labels,initial)?initial:initial==='add'?'note':'file'
    const body=el(form,'div','wm-picker')
    let folder=''
    const confirm=()=>changing?'Quelle ersetzen':'Karte einfügen'
    function chooseWeb(){
      const label=el(body,'label','','HTTPS-Adresse')
      const input=el(label,'input')
      input.type='url';input.placeholder='https://…';input.maxLength=2048
      if(changing&&card?.type==='link')input.value=card.url
      el(body,'p','','Die Karte zeigt die Adresse. Erst beim Öffnen rufst du die Webseite in einem neuen Tab auf.')
      button(body,confirm(),()=>run(async()=>{
        const url=safeLink(input.value.trim())
        if(!url)throw Error('Bitte eine gültige HTTPS-Adresse ohne Anmeldedaten eingeben.')
        await apply({type:'link',url:url.href,width:340,height:150,color:'#bc99ff'})
      }),'wm-primary')
    }
    async function chooseSection(item){
      const data=await request({action:'inspect',file:item.file})
      body.replaceChildren()
      const base=data.kind==='base'
      const back=button(body,'‹ Andere Datei wählen',()=>run(pick),'wm-back')
      back.title=item.file
      el(body,'strong','wm-path',item.file)
      const label=el(body,'label','',base?'Ansicht':'Überschrift oder Block')
      const section=el(label,'select')
      section.add(new Option(base?'Standardansicht':'Ganze Notiz',''))
      for(const path of data.sections)section.add(new Option(path.slice(1),path))
      if(card?.file===item.file&&data.sections.includes(card.subpath))section.value=card.subpath
      const preview=el(body,'pre','wm-preview')
      section.onchange=()=>{preview.textContent=excerpt(data,section.value)}
      section.onchange()
      button(body,confirm(),()=>run(()=>apply(toNode(data,section.value))),'wm-primary')
    }
    async function pick(){
      body.replaceChildren()
      const type=category.value
      if(type==='web')return chooseWeb()
      const data=await request({action:'browse',folder})
      const crumbs=el(body,'div','wm-line')
      if(folder)button(crumbs,'‹ Zurück',()=>run(async()=>{folder=folder.split('/').slice(0,-1).join('/');await pick()}),'wm-back')
      el(crumbs,'span','wm-path',folder||'Workflow')
      const search=el(body,'input')
      search.type='search';search.placeholder='In diesem Ordner suchen'
      search.setAttribute('aria-label',search.placeholder)
      const list=el(body,'div','wm-list')
      const draw=()=>{
        list.replaceChildren()
        const q=search.value.toLocaleLowerCase('de')
        for(const item of data.items){
          const dir=item.kind==='folder'
          if(!dir&&item.kind!==type&&!(type==='file'&&['pdf','audio','image'].includes(item.kind)))continue
          const title=leaf(item.file)
          if(!title.toLocaleLowerCase('de').includes(q))continue
          const b=button(list,'',()=>run(async()=>{
            if(dir){folder=item.file;return pick()}
            if(['note','base'].includes(type))return chooseSection(item)
            await request({action:'inspect',file:item.file})
            await apply(toNode(item))
          }))
          el(b,'span','',title)
          el(b,'small','',dir?'Ordner ›':types[item.kind])
        }
        if(!list.children.length)el(list,'p','','Keine passenden Einträge.')
      }
      search.oninput=draw;draw()
      if(type==='folder'){
        el(body,'p','','Öffne einen Unterordner. Die Karte zeigt seinen Inhalt bei jedem Aufruf neu an.')
        const add=button(body,'Diesen Ordner '+(changing?'übernehmen':'einfügen'),()=>run(()=>apply(toNode({kind:'folder',file:folder}))),'wm-primary')
        add.disabled=!folder
      }else{
        const input=el(body,'input')
        input.type='file';input.accept=accept[type];input.hidden=true
        input.onchange=()=>run(async()=>{
          const file=input.files[0];input.value=''
          if(!file)return
          const item=await upload(file)
          if(type==='note'||type==='base')return chooseSection(item)
          await apply(item)
        })
        button(body,'Datei in den Workflow kopieren …',()=>input.click(),'wm-primary')
        el(body,'p','wm-limit',type==='file'?'Bilder bis 10 MiB · PDF und Audio bis 24 MiB':'UTF-8 bis 512 KiB')
      }
    }
    category.onchange=()=>{folder='';run(pick)}
    if(changing&&['note','base'].includes(initial)){
      folder=card.file.split('/').slice(0,-1).join('/')
      run(async()=>{
        try{await chooseSection(card)}catch{
          folder='';await pick();alert.textContent='Aktuelle Datei nicht verfügbar. Bitte eine andere wählen.'
        }
      })
    }else run(pick)
  }

  function excerpt(data,path){
    if(!path)return data.text
    const lines=data.text.split(/\r?\n/)
    if(data.kind==='base'){
      const start=lines.findIndex(line=>line.trim().replace(/^-\s+/,'').replace(/^name:\s*/,'').replace(/^(['"])(.*)\1$/,'$2')===path.slice(1))
      if(start<0)return 'Diese Ansicht wurde umbenannt oder entfernt.'
      let a=start,b=start+1
      while(a>0&&!/^\s*-\s+/.test(lines[a]))a--
      while(b<lines.length&&!/^(?:\s*-\s+|[^\s#])/.test(lines[b]))b++
      return lines.slice(a,b).join('\n')
    }
    if(path.startsWith('#^')){
      const i=lines.findIndex(l=>l.trimEnd().endsWith(path.slice(1)))
      if(i<0)return 'Dieser Block fehlt.'
      let a=i
      while(a>0&&lines[a-1].trim())a--
      return lines.slice(a,i+1).join('\n')
    }
    const start=lines.findIndex(l=>l.trim().replace(/^#{1,6}\s+/,'').replace(/\s+#+$/,'')===path.slice(1)&&/^\s*#{1,6}\s/.test(l))
    if(start<0)return 'Diese Überschrift wurde umbenannt oder entfernt.'
    const depth=lines[start].trim().match(/^#+/)[0].length
    let end=start+1
    while(end<lines.length&&!(lines[end].trim().match(/^(#{1,6})\s/)?.[1].length<=depth))end++
    return lines.slice(start,end).join('\n').trimEnd()
  }

  function showFile(n){
    const {dialog,form,run}=modal(leaf(n.studioFolder||n.file))
    run(async()=>{
      if(n.studioFolder){
        const {items}=await request({action:'browse',folder:n.studioFolder})
        el(form,'p','wm-path',n.studioFolder)
        const list=el(form,'div','wm-list')
        for(const item of items)button(list,leaf(item.file)+(item.kind==='folder'?' ›':''),()=>showFile(toNode(item)))
        if(!items.length)el(form,'p','','Dieser Ordner hat keine unterstützten Dateien.')
        return
      }
      const data=await request({action:'inspect',file:n.file})
      el(form,'p','wm-path',n.file)
      if(['note','base'].includes(data.kind)){
        el(form,'pre','wm-preview',excerpt(data,n.subpath))
        if(data.kind==='base')el(form,'p','','Lokale Ansicht der Definition. Tabellen und Formeln werden in Obsidian ausgewertet.')
      }else if(['audio','pdf'].includes(data.kind)){
        const blob=await request({action:'read',file:n.file})
        if(!dialog.open)return
        const src=URL.createObjectURL(blob)
        dialog.addEventListener('close',()=>URL.revokeObjectURL(src),{once:true})
        if(data.kind==='audio'){
          const audio=el(form,'audio')
          audio.controls=true;audio.src=src
          dialog.addEventListener('close',()=>audio.pause(),{once:true})
        }
        const save=el(form,'a','wm-primary','Datei herunterladen')
        save.download=leaf(n.file);save.href=src
      }
      const obs=el(form,'a','wm-open','Datei in Obsidian öffnen ↗')
      obs.href=data.obsidianUrl
    })
  }
  function render(content,n){
    const type=kind(n)
    const web=type==='web',url=web?safeLink(n.url):null
    content.classList.add('wm-card')
    el(content,'small','',types[type])
    el(content,'b','',web?url?.hostname||'Ungültige Adresse':leaf(n.studioFolder||n.file).replace(/\.(md|base)$/i,''))
    const detail=web?n.url:n.subpath||n.studioFolder||n.file
    el(content,'span','',detail).title=detail
    const open=button(content,web?'Webseite öffnen ↗':type==='folder'?'Inhalt anzeigen':'Datei öffnen',()=>{
      if(web){if(url)window.open(url.href,'_blank','noopener,noreferrer')}
      else showFile(n)
    })
    open.disabled=web&&!url
  }
  window.studioMedia={open,render,upload}
})()
