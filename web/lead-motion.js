;(()=>{
  const leadIds=['codex','herbert']
  const figures=new Map()
  const assets=new Map()
  const reduce=matchMedia('(prefers-reduced-motion: reduce)')
  const turnMs={herbert:2640,codex:4080}
  const allowed=()=>!reduce.matches&&!document.hidden&&document.body.dataset.studioPaused!=='true'
  const asset=(id,name)=>'/c2/lead/'+id+'/'+name
  const file=(id,name)=>{
    const path=asset(id,name)
    if(!assets.has(path)){
      assets.set(path,new Promise(resolve=>{
        const img=new Image()
        img.onload=()=>resolve(path)
        img.onerror=()=>resolve('')
        img.src=path
      }))
    }
    return assets.get(path)
  }
  const texts={
    neutral:{name:'Neutral',flag:'',description:'Neutraler Ausdruck'},
    cute:{name:'Süß',flag:'💗',description:'Süßer Ausdruck mit Herz'},
    angry:{name:'Sauer',flag:'💢',description:'Ärgerlicher Ausdruck'},
    thinking:{name:'Nachdenken',flag:'💭',description:'Nachdenklicher Ausdruck'},
    lookup:{name:'Hochschauen',flag:'',description:'Blick nach oben'},
    lookdown:{name:'Runterschauen',flag:'',description:'Blick nach unten'},
    curious:{name:'Neugierig',flag:'❔',description:'Neugieriger Ausdruck'},
    blink:{name:'Blinzeln',flag:'',description:'Augen geschlossen'}
  }
  const assign=(img,src)=>{if(img.getAttribute('src')!==src)img.src=src}
  function create(id){
    const frame=document.createElement('span')
    frame.className='lead-figure';frame.dataset.figure=id;frame.setAttribute('aria-hidden','true')
    const fallback=document.createElement(id==='codex'?'img':'span')
    if(id==='codex'){fallback.src='/codex.png';fallback.alt=''}
    else fallback.className='peng'
    const picture=document.createElement('img');picture.alt='';picture.className='lead-art';picture.hidden=true
    const flag=document.createElement('span');flag.className='lead-emotion';flag.hidden=true
    frame.append(fallback,picture,flag)
    const v={frame,fallback,picture,flag,id,neutral:'',seq:0,pictureSeq:0,timer:0,last:0,turning:false}
    file(id,'neutral.png').then(path=>{if(path){v.neutral=path;still(v)}})
    picture.addEventListener('error',()=>{
      v.picture.hidden=true;v.fallback.hidden=false
      if(v.turning)reset(v)
    })
    return v
  }
  function still(v){
    if(v.turning||v.frame.dataset.expression&&v.frame.dataset.expression!=='neutral')return
    const stillArt=v.stateArt||v.neutral
    if(stillArt){assign(v.picture,stillArt);v.picture.hidden=false;v.fallback.hidden=true}
    else{v.picture.hidden=true;v.fallback.hidden=false}
    if(v.office){
      v.flag.textContent=v.stateArt?'💭':''
      v.flag.hidden=!v.stateArt
    }
  }
  function reset(v){
    clearTimeout(v.timer);v.seq++;v.turning=false
    delete v.frame.dataset.turning
    still(v)
  }
  async function turn(v,force=false){
    if(!allowed()||v.turning||v.beat||(!force&&Date.now()-v.last<3600))return false
    const seq=++v.seq
    const path=await file(v.id,'turn.webp')
    if(!path||!v.frame.isConnected||!allowed()||seq!==v.seq)return false
    v.last=Date.now();v.turning=true;v.frame.dataset.turning='true'
    v.frame.dataset.expression='neutral';v.flag.hidden=true
    // A unique URL starts frame zero instead of resuming a previously decoded loop.
    assign(v.picture,path+'?play='+v.last)
    v.picture.hidden=false;v.fallback.hidden=true
    v.timer=setTimeout(()=>reset(v),turnMs[v.id])
    return true
  }
  async function expression(v,key){
    reset(v)
    const seq=++v.pictureSeq
    v.frame.dataset.expression=key
    const selected=texts[key]
    const path=key==='neutral'?v.neutral:await file(v.id,key+'.png')
    if(seq!==v.pictureSeq||!v.frame.isConnected)return false
    if(path){assign(v.picture,path);v.picture.hidden=false;v.fallback.hidden=true}
    else if(key!=='neutral'){
      v.frame.dataset.expression='neutral';v.flag.hidden=true;still(v);return false
    }else{
      v.picture.hidden=true;v.fallback.hidden=false
    }
    v.flag.textContent=selected.flag;v.flag.hidden=!selected.flag
    return true
  }
  function clearBeat(v){
    if(!v.beat)return
    clearTimeout(v.beatTimer);v.beat=0;++v.pictureSeq
    v.frame.dataset.expression='neutral';v.flag.hidden=true;still(v)
  }
  async function react(v,key,eventAt){
    clearBeat(v);reset(v)
    v.beat=eventAt
    if(!await expression(v,key)||v.beat!==eventAt||!allowed()){
      if(v.beat===eventAt)clearBeat(v)
      return
    }
    v.beatTimer=setTimeout(()=>clearBeat(v),3400)
  }
  function render(el,id,pose,bio,mode,online,eventAt){
    if(!leadIds.includes(id))return
    let v=figures.get(id)
    if(!v){
      v=create(id);v.office=true;figures.set(id,v)
      el.addEventListener('pointerenter',ev=>{if(ev.pointerType!=='touch')void turn(v)})
      el.addEventListener('focus',()=>void turn(v))
      setTimeout(()=>{if(el.getClientRects().length)void turn(v)},id==='herbert'?4000:1800)
    }
    const old=v.eventAt
    const newSignal=online&&Number.isFinite(eventAt)&&eventAt>0&&(old===undefined||eventAt>old)
    if(online&&(old===undefined||newSignal))v.eventAt=newSignal?eventAt:Date.now()
    if(v.beat&&(newSignal||mode!==v.mode))clearBeat(v)
    if(mode!==v.mode){
      v.mode=mode;v.stateArt='';still(v)
      if(mode==='thinking')file(id,'thinking.png').then(path=>{
        if(v.mode==='thinking'&&path){v.stateArt=path;still(v)}
      })
    }
    if(id==='herbert')v.fallback.style.backgroundPosition=pose%4*100/3+'% '+(pose>=4?100:0)+'%'
    if(el.firstElementChild!==v.frame)el.prepend(v.frame)
    if(newSignal&&old!==undefined&&Date.now()-eventAt<60000&&allowed()&&el.getClientRects().length){
      if(mode==='done'||mode==='failed')void react(v,mode==='done'?'cute':'angry',eventAt)
    }
    const current=el.querySelector('.bio')
    if(!current||current.outerHTML!==bio){
      const t=document.createElement('template');t.innerHTML=bio
      if(current)current.replaceWith(t.content)
      else el.append(t.content)
    }
  }
  function preview(id){
    const host=document.querySelector('[data-lead-preview]')
    if(!host||!leadIds.includes(id))return
    const v=create(id);v.frame.classList.add('lead-preview-figure')
    const toolbar=document.createElement('div');toolbar.className='lead-preview-actions'
    const result=document.createElement('p');result.className='lead-preview-result';result.setAttribute('role','status')
    const descr=document.createElement('p');descr.textContent='Figuren-Vorschau. Der Arbeitsstatus bleibt unverändert.'
    const controls=[]
    for(const [key,item] of Object.entries(texts)){
      const b=document.createElement('button');b.type='button';b.textContent=item.name;b.dataset.expression=key
      b.setAttribute('aria-pressed',String(key==='neutral'))
      b.onclick=async()=>{
        const ok=await expression(v,key)
        if(!v.frame.isConnected)return
        if(ok)for(const button of controls)button.setAttribute('aria-pressed',String(button===b))
        result.textContent=ok?item.description:'Dieses Ausdrucksbild ist noch nicht verfügbar.'
      }
      toolbar.append(b);controls.push(b)
      if(!['neutral','cute','angry'].includes(key)){
        b.hidden=true
        file(id,key+'.png').then(path=>{if(path)b.hidden=false})
      }
    }
    const spin=document.createElement('button');spin.type='button';spin.textContent='Drehen';spin.dataset.action='turn'
    spin.onclick=async()=>{
      if(!allowed()){result.textContent='Animationen sind gerade pausiert.';return}
      if(v.turning)return
      ++v.pictureSeq
      if(await turn(v,true)){
        controls.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.expression==='neutral')))
        result.textContent='Rundumdrehung'
      }else if(v.frame.isConnected)result.textContent='Die Drehgrafik ist noch nicht verfügbar.'
    }
    toolbar.append(spin);host.replaceChildren(v.frame,toolbar,result,descr)
    const modal=document.querySelector('#modal')
    const stopPreview=()=>{if(!allowed()&&v.turning)reset(v)}
    const cleanup=()=>{
      reset(v);observer.disconnect()
      modal.removeEventListener('close',cleanup)
      reduce.removeEventListener('change',stopPreview)
      document.removeEventListener('visibilitychange',stopPreview)
    }
    const observer=new MutationObserver(()=>{
      if(!v.frame.isConnected)cleanup()
      else stopPreview()
    })
    observer.observe(modal,{attributes:true,childList:true,subtree:true})
    observer.observe(document.body,{attributes:true,attributeFilter:['data-studio-paused']})
    modal.addEventListener('close',cleanup)
    reduce.addEventListener('change',stopPreview)
    document.addEventListener('visibilitychange',stopPreview)
  }
  function cancel(){
    if(!allowed())for(const v of figures.values()){if(v.turning)reset(v);clearBeat(v)}
  }
  reduce.addEventListener('change',cancel)
  document.addEventListener('visibilitychange',cancel)
  new MutationObserver(cancel).observe(document.body,{attributes:true,attributeFilter:['data-studio-paused']})
  window.studioLeadMotion={render,preview}
})()
