// Loaded by the local development server only. Changes last for this tab.
;(()=>{
  const button=document.querySelector('#debug')
  button.hidden=false
  const panel=document.createElement('dialog')
  panel.id='diagnose'
  panel.setAttribute('aria-label','Studio Debug')
  panel.innerHTML=`
    <form method="dialog"><button aria-label="Schließen">×</button><h2>Studio Debug</h2></form>
    <p>Lokale Vorschau für diesen Tab</p>
    <section><strong>Monitore</strong>
    <div><select aria-label="Monitor auswählen"></select><button id="pickDesk">Auswählen</button></div>
    <button id="dbg-preview"></button>
    <p id="measurement"></p>
    <div id="monitorOptions"></div></section>
    <section><strong>Büro und Feed</strong><div id="officeOptions"></div></section>
    <p id="diagInfo"></p>
    <div><button id="dbg-undo">Rückgängig</button><button id="resetDebug">Standardwerte</button></div>`
  const style=document.createElement('style')
  style.textContent=`
    #diagnose{position:fixed;inset:calc(var(--head) + 8px) 9px auto auto;z-index:25;margin:0;padding:16px;width:min(355px,95vw);max-height:calc(100dvh - var(--head) - 16px);font-size:14px;scrollbar-width:thin}
    #diagnose form button{float:right;padding-block:0;font-size:19px}
    #diagnose h2{font-size:19px}#diagnose p{margin:8px 0;font-size:13px;color:var(--muted)}
    #diagnose section{border-block-start:1px solid var(--edge);padding:10px 0}
    #diagnose section>div:first-of-type:not(#officeOptions),#diagnose>div{display:flex;gap:6px;margin-block:7px}
    #diagnose select{flex:1;min-width:0}#diagnose button{background:#523452}#diagnose button:hover{background:#714361}
    #diagnose label{display:grid;grid-template-columns:87px 1fr 62px 20px;align-items:center;gap:6px;margin-top:8px;font-size:13px}
    #diagnose input{padding:4px;width:100%;margin:0;accent-color:var(--a)}
    #diagnose #measurement.warn{color:#ffc792}
    .dbg-pick .desk:has(.monitor){outline:2px solid var(--a);cursor:crosshair}
    .dbg-focused .monitor{outline:1px dashed #fff7cd}
    @media(min-width:1121px){#layout:not(.no-side){grid-template-columns:minmax(0,1fr) min(32vw,var(--rail))}}
  `
  document.head.append(style);document.body.append(panel)
  const get=sel=>panel.querySelector(sel)
  const choice=get('select'),back=get('#dbg-undo'),preview=get('#dbg-preview')
  choice.add(new Option('Alle Monitore','all'))
  for(let i=1;i<=6;i++)choice.add(new Option('Platz '+String(i).padStart(2,'0'),String(i)))
  const config=window.studioDebug={glow:1,popMs:550}
  const fields=[
    ['w','Breite',100,60,150,1,'%','Breite relativ zur Monitorfläche'],
    ['h','Höhe',100,60,150,1,'%','Höhe relativ zur Monitorfläche'],
    ['font','Schrift',100,60,180,5,'%','Größe der Aufgabe auf dem Monitor'],
    ['rail','Seitenleiste',100,80,150,5,'%','Breite für Chat und Feed auf großen Bildschirmen'],
    ['glow','Neonlicht',1,0,2,.1,'×','Lichtstärke belegter Plätze'],
    ['popMs','Einblenden',550,0,1500,50,'ms','Dauer der Animation bei neuen Meldungen']
  ]
  const controls={},history=[]
  let screens={},picking=false,openPreview=false
  const isDemo=()=>document.body.classList.contains('demo')
  function measure(){
    if(!panel.open)return
    const m=get('#measurement')
    const visible=[...document.querySelectorAll('.desk .monitor')].filter(e=>e.offsetWidth&&(choice.value==='all'||e.closest('.desk').dataset.slot===choice.value))
    const clipped=visible.some(e=>{
      const b=e.querySelector('b')
      return b.scrollHeight>e.clientHeight+1||b.scrollWidth>b.clientWidth+1||e.scrollWidth>e.clientWidth+1
    })
    m.classList.toggle('warn',clipped)
    m.textContent=visible.length?[...new Set(visible.map(e=>e.clientWidth+' × '+e.clientHeight))].join(', ')+' px'+(clipped?' · Text abgeschnitten':''):'Kein Monitor sichtbar. Wähle die Rollen-Vorschau zum Testen.'
    preview.textContent=isDemo()?'Vorschau beenden':'Rollen-Vorschau starten'
    get('#diagInfo').textContent=(connected?'Feed verbunden':'Feed offline')+' · '+data.events.filter(e=>live(e)&&latest(e.id)===e).length+' frische Signale'
  }
  function apply(){
    for(const desk of document.querySelectorAll('.desk')){
      const s={...screens.all,...screens[desk.dataset.slot]}
      desk.classList.toggle('dbg-focused',panel.open&&choice.value===desk.dataset.slot)
      const scene=desk.querySelector('.scene')
      scene.style.setProperty('--screen-w','calc(var(--w) * '+((s.w??100)/100)+')')
      scene.style.setProperty('--screen-h','calc(var(--h) * '+((s.h??100)/100)+')')
      scene.style.setProperty('--screen-font','calc(clamp(8px,5.2cqw,17px) * '+((s.font??100)/100)+')')
    }
    const rail=config.rail??100
    document.documentElement.style.setProperty('--rail','max(280px,calc(clamp(295px,18.5vw,420px) * '+rail/100+'))')
    window.dispatchEvent(new Event('studio-debug'))
    measure()
  }
  function sync(){
    fields.forEach(([key,,initial],i)=>{
      const v=i<3?(screens[choice.value]?.[key]??screens.all?.[key]??initial):config[key]??initial
      for(const field of controls[key])field.value=v
    })
    back.disabled=!history.length
    apply()
  }
  function remember(){
    history.push(structuredClone({screens,config}))
    if(history.length>60)history.shift()
    back.disabled=false
  }
  fields.forEach(([key,title,initial,min,max,step,unit,hint],i)=>{
    const row=document.createElement('label')
    row.title=hint;row.textContent=title
    const range=document.createElement('input'),number=document.createElement('input')
    controls[key]=[range,number]
    range.type='range';range.id='dbg-'+key;number.type='number'
    for(const input of controls[key]){
      Object.assign(input,{min,max,step,value:initial})
      input.setAttribute('aria-label',title+(input===range?'':' als Zahl'))
      input.oninput=()=>{
        if(!Number.isFinite(input.valueAsNumber))return
        range.value=input.valueAsNumber
        const v=range.valueAsNumber
        if(input===range)number.value=v
        remember()
        if(i<3){
          if(choice.value==='all')Object.values(screens).forEach(s=>delete s[key])
          ;(screens[choice.value]??={})[key]=v
        }else config[key]=v
        apply()
      }
      input.onchange=sync
      input.onblur=sync
    }
    row.append(range,number,unit)
    get(i<3?'#monitorOptions':'#officeOptions').append(row)
  })
  back.onclick=()=>{
    if(!history.length)return
    const v=history.pop();screens=v.screens;Object.assign(config,{rail:100},v.config);sync()
  }
  get('#resetDebug').onclick=()=>{remember();screens={};Object.assign(config,{rail:100,glow:1,popMs:550});sync()}
  choice.onchange=sync
  preview.onclick=()=>{openPreview=!isDemo();window.previewStudio(openPreview);sync()}
  function pick(on){
    picking=on
    document.body.classList.toggle('dbg-pick',on)
    panel.style.visibility=on?'hidden':''
  }
  get('#pickDesk').onclick=()=>{
    if(!document.querySelector('.desk .monitor')||!$('#board').hidden){openPreview=true;window.previewStudio(true)}
    pick(true)
  }
  document.addEventListener('click',ev=>{
    if(!picking)return
    ev.preventDefault();ev.stopImmediatePropagation()
    const desk=ev.target.closest('.desk:has(.monitor)')
    if(desk)choice.value=desk.dataset.slot
    pick(false);sync()
  },true)
  document.addEventListener('keydown',ev=>{
    if(ev.key==='Escape'&&panel.open&&!document.querySelector('dialog[open]:not(#diagnose)')){
      ev.preventDefault();ev.stopImmediatePropagation()
      if(picking)pick(false);else panel.close()
    }
  },true)
  panel.onclose=()=>{pick(false);if(openPreview&&isDemo())window.previewStudio(false);openPreview=false;apply()}
  button.onclick=()=>{if(panel.open)panel.close();else{panel.show();sync()}}
  window.addEventListener('studio-seating',apply)
  window.addEventListener('resize',measure)
  window.addEventListener('studio-workspace',measure)
})()
