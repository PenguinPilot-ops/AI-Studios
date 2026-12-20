// A small Markdown subset for text cards. Never insert card content as HTML.
;(()=>{
  const marks={bold:['**','strong'],italic:['*','em'],underline:['<u>','u','</u>'],
    strike:['~~','s'],highlight:['==','mark'],code:['`','code']}
  const tags=Object.fromEntries(Object.values(marks).map(([m,tag])=>[m,tag]))
  const validColor=s=>typeof s==='string' && /^#[0-9a-f]{6}$/i.test(s)
  const validSize=n=>Number.isFinite(n) && n>=8 && n<=144
  const heading=/^(#{1,6})[ \t]+/
  const list=/^([ \t]*)(?:[-+*][ \t]+(?:\[([ xX])\][ \t]+)?|\d+\.[ \t]+)/
  const tokens=/`[^`\n]+`|\[[^\]\n]{1,2048}\]\(https?:\/\/[^\s()<>"']{1,4096}\)|<\/?u>|\*{1,3}|~~|==/gi

  function inline(element,value){
    // Keep incomplete delimiters literal, including when a card is still being typed.
    let node=element,offset=0
    const stack=[]
    function marker(m){
      const last=stack.at(-1)
      if(last && last.end===m){
        if(!node.hasChildNodes())node.replaceWith(last.open+m)
        node=stack.pop().parent
      }else if(stack.length<8 && Object.hasOwn(tags,m)){
        stack.push({open:m,end:m==='<u>'?'</u>':m,parent:node})
        const inner=document.createElement(tags[m])
        node.append(inner)
        node=inner
      }else node.append(m)
    }
    for (const match of value.matchAll(tokens)){
      if(match.index>offset)node.append(value.slice(offset,match.index))
      const part=match[0]
      if(part.startsWith('`')){
        const code=document.createElement('code')
        code.textContent=part.slice(1,-1)
        node.append(code)
      }else if(part.startsWith('[')){
        const split=part.indexOf('](')
        try{
          const url=new URL(part.slice(split+2,-1))
          if(url.username||url.password||!['https:','http:'].includes(url.protocol))throw Error()
          const link=document.createElement('a')
          link.href=url.href
          link.title=url.href
          link.textContent=part.slice(1,split)
          link.target='_blank'
          link.rel='noopener noreferrer'
          node.append(link)
        }catch{node.append(part)}
      }else if(part==='***'){
        const innerFirst=stack.at(-1)?.end==='*'
        marker(innerFirst?'*':'**')
        marker(innerFirst?'**':'*')
      }else marker(part)
      offset=match.index+part.length
    }
    if(offset<value.length)node.append(value.slice(offset))
    while(stack.length){
      const {open,parent}=stack.pop()
      const content=document.createDocumentFragment()
      while(node.firstChild)content.append(node.firstChild)
      node.replaceWith(open,content)
      node=parent
    }
  }
  function render(element,raw,n={}){
    element.replaceChildren()
    element.style.color=validColor(n.studioTextColor)?n.studioTextColor:''
    element.style.fontSize=validSize(n.studioFontSize)?n.studioFontSize+'px':''
    for(const [index,line] of String(raw??'').split(/\r?\n/).entries()){
      if(index)element.append('\n')
      const h=heading.exec(line),bullet=list.exec(line)
      if(h){
        const title=document.createElement('strong')
        title.className='wf-h'+h[1].length
        inline(title,line.slice(h[0].length))
        element.append(title)
      }else if(bullet && !/\d+\./.test(bullet[0])){
        const symbol=bullet[2]===undefined?'•':bullet[2]===' '?'☐':'☑'
        element.append(bullet[1]+symbol+' ')
        inline(element,line.slice(bullet[0].length))
      }else inline(element,line)
    }
  }

  function attach({root,input,item,onStyle,commit}){
    const bar=document.createElement('div')
    bar.className='wf-format'
    bar.setAttribute('role','toolbar')
    bar.setAttribute('aria-label','Text formatieren')
    const abort=new AbortController()
    const listen=(el,event,fn)=>el.addEventListener(event,fn,{signal:abort.signal})
    const focus=()=>input.focus({preventScroll:true})
    const controls={}
    function control(el,title,tip=title){
      el.title=tip
      el.setAttribute('aria-label',title)
      bar.append(el)
      return el
    }
    function button(name,title,content,key=''){
      const b=control(document.createElement('button'),title,key?title+' ('+key+')':title)
      b.type='button'
      b.dataset.format=name
      b.innerHTML=content
      b.onclick=()=>apply(name)
      controls[name]=b
    }
    const block=control(document.createElement('select'),'Absatzformat')
    block.add(new Option('Absatz','0'))
    for(let i=1;i<=6;i++)block.add(new Option('Überschrift '+i,String(i)))
    block.onchange=()=>apply('heading')
    const size=control(document.createElement('input'),'Schriftgröße','Schriftgröße der Karte in Pixeln')
    size.type='number';size.min='8';size.max='144';size.step='1'
    size.placeholder='16'
    if(validSize(item.studioFontSize))size.value=item.studioFontSize
    const unit=document.createElement('small')
    unit.textContent='px'
    bar.append(unit)
    button('bold','Fett','<strong>B</strong>','Strg B')
    button('italic','Kursiv','<em>I</em>','Strg I')
    button('underline','Unterstreichen','<u>U</u>','Strg U')
    button('strike','Durchstreichen','<s>S</s>','Strg Umschalt X')
    const picker=control(document.createElement('label'),'Textfarbe','Textfarbe der Karte')
    picker.textContent='A'
    const color=document.createElement('input')
    color.type='color'
    color.value=validColor(item.studioTextColor)?item.studioTextColor:'#f6f5ff'
    color.setAttribute('aria-label','Textfarbe')
    picker.append(color)
    button('highlight','Hervorheben','<mark>ab</mark>','Strg Umschalt H')
    const icon=d=>'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+d+'"/></svg>'
    button('bullet','Aufzählung',icon('M3 5h1 M3 12h1 M3 19h1 M9 5h12 M9 12h12 M9 19h12'),'Strg Umschalt 8')
    button('number','Nummerierte Liste',icon('M2 5l2-2v6 M2 9h4 M2 15c2-3 6-1 3 2l-3 3h4 M10 6h11 M10 17h11'),'Strg Umschalt 7')
    button('check','Checkliste',icon('M3 3h18v18H3z M7 12l4 4 6-8'),'Strg Umschalt 9')
    button('link','Link einfügen',icon('M9 15l6-6 M7 12l-2 2a4 4 0 0 0 6 6l3-3 M17 12l2-2a4 4 0 0 0-6-6l-3 3'),'Strg K')
    button('code','Code','&lt;/&gt;','Strg E')
    button('reset','Schriftgröße und Textfarbe zurücksetzen','T×')
    button('done','Bearbeitung abschließen',icon('M4 13l5 5L20 6'),'Enter')
    root.append(bar)
    root.classList.add('wf-format-open')

    function preview(){
      input.style.fontSize=validSize(size.valueAsNumber)?size.value+'px':''
      input.style.color=color.value
      picker.style.setProperty('--swatch',color.value)
    }
    function setSize(){
      if(size.value)size.value=Math.max(8,Math.min(144,Math.round(size.valueAsNumber)))
      preview()
      onStyle({studioFontSize:size.valueAsNumber||null})
    }
    size.oninput=preview
    size.onchange=setSize
    color.oninput=preview
    color.onchange=()=>{preview();onStyle({studioTextColor:color.value});focus()}
    preview()

    function selectedLines(){
      const s=input.value,a=input.selectionStart,b=input.selectionEnd
      const start=a?s.lastIndexOf('\n',a-1)+1:0
      const end=s.indexOf('\n',b>a&&s[b-1]==='\n'?b-1:b)
      return [start,end<0?s.length:end]
    }
    // A single star is italic, a pair is bold, three together apply both.
    function wrapped(name,s,a,b){
      const [open,,close=open]=marks[name]
      if(a<open.length||!s.startsWith(open,a-open.length)||!s.startsWith(close,b))return false
      return name!=='italic'||!(s[a-2]==='*'&&s[b+1]==='*')||s[a-3]==='*'&&s[b+2]==='*'
    }
    function update(){
      const a=input.selectionStart,b=input.selectionEnd,s=input.value
      const start=selectedLines()[0],first=s.slice(start,start+50)
      block.value=String(heading.exec(first)?.[1].length||0)
      for(const name of Object.keys(marks))controls[name].setAttribute('aria-pressed',String(wrapped(name,s,a,b)))
    }
    function replace(start,end,value,offset=0,length=value.length){
      focus()
      input.setRangeText(value,start,end,'end')
      input.setSelectionRange(start+offset,start+offset+length)
      input.dispatchEvent(new Event('input',{bubbles:true}))
    }
    function apply(name){
      const a=input.selectionStart,b=input.selectionEnd,s=input.value
      const selected=s.slice(a,b)
      if(name==='done'){commit();return}
      if(name==='reset'){
        size.value='';color.value='#f6f5ff';preview()
        onStyle({studioFontSize:null,studioTextColor:null})
        focus();return
      }
      if(name==='link'){
        const isURL=/^https?:\/\/[^\s()]+$/i.test(selected)
        const title=isURL?'Link':selected.replace(/\r?\n/g,' ')||'Link'
        const href=isURL?selected:'https://'
        replace(a,b,'['+title+']('+href+')',isURL?1:title.length+3,isURL?title.length:href.length)
        return
      }
      if(Object.hasOwn(marks,name)){
        const [open,,close=open]=marks[name]
        if(wrapped(name,s,a,b)){
          replace(a-open.length,b+close.length,selected)
        }else if(selected.includes('\n')){
          const lines=selected.split('\n')
          const remove=lines.every(l=>!l||wrapped(name,l,open.length,l.length-close.length))
          replace(a,b,lines.map(l=>!l?'':remove?l.slice(open.length,-close.length):open+l+close).join('\n'))
        }else if(selected.length>=open.length+close.length&&wrapped(name,selected,open.length,selected.length-close.length)){
          replace(a,b,selected.slice(open.length,-close.length))
        }else replace(a,b,open+selected+close,open.length,selected.length)
        return
      }
      const [start,end]=selectedLines()
      const lines=s.slice(start,end).split('\n')
      const bullets={bullet:'- ',check:'- [ ] ',number:'1. '}
      const remove=name!=='heading'&&lines.every(line=>name==='number'?/^\d+\. /.test(line):
        name==='check'?/^- \[[ xX]\] /.test(line):line.startsWith('- ')&&!line.startsWith('- ['))
      const value=lines.map((l,i)=>{
        if(name==='heading')return (block.value==='0'?'':'#'.repeat(Number(block.value))+' ')+l.replace(heading,'')
        const prefix=remove?'':name==='number'?(i+1)+'. ':bullets[name]
        return prefix+l.replace(list,'')
      }).join('\n')
      if(a===b)replace(start,end,value,Math.max(0,value.length-(end-a)),0)
      else replace(start,end,value)
    }
    listen(input,'keydown',e=>{
      if(!(e.ctrlKey||e.metaKey)||e.altKey||e.isComposing)return
      const key=e.key.toLowerCase()
      const name=e.shiftKey?({x:'strike',h:'highlight'}[key]||{Digit7:'number',Digit8:'bullet',Digit9:'check'}[e.code]):
        {b:'bold',i:'italic',u:'underline',e:'code',k:'link'}[key]
      if(name){e.preventDefault();e.stopPropagation();apply(name)}
    })
    for(const event of ['input','select','keyup','click','selectionchange'])listen(input,event,update)
    listen(bar,'mousedown',e=>{
      if(!e.target.closest('input,select,label'))e.preventDefault()
    })
    listen(bar,'keydown',e=>{
      if(e.key==='Escape'||e.key==='Enter'&&e.target===size){
        e.preventDefault();e.stopPropagation();focus()
      }
    })
    listen(bar,'focusout',e=>{
      if(e.relatedTarget!==input && !bar.contains(e.relatedTarget) && e.relatedTarget)commit()
    })
    listen(document,'pointerdown',e=>{
      if(bar.contains(document.activeElement)&&!bar.contains(e.target)&&e.target!==input){
        // Let change run before blur, even when the pointer lands on a non-focusable element.
        document.activeElement.blur()
        commit()
      }
    })
    function place(){
      const area=root.getBoundingClientRect(),r=input.getBoundingClientRect()
      const top=root.querySelector('.wf-surface')?.getBoundingClientRect().top??area.top
      const bottom=root.querySelector('.wf-zoom')?.getBoundingClientRect().top??area.bottom
      bar.classList.remove('wf-format-strip')
      if(Math.max(r.top-top,bottom-r.bottom)<bar.offsetHeight+12)bar.classList.add('wf-format-strip')
      const h=bar.offsetHeight+10
      const y=r.top>top+h?r.top-h:r.bottom+h<bottom?r.bottom+8:Math.max(area.top,top-h)
      bar.style.top=Math.max(0,Math.min(area.height-h,Math.round(y-area.top)))+'px'
      bar.style.left=Math.max(4,Math.min((r.left+r.right-bar.offsetWidth)/2-area.left,area.width-bar.offsetWidth-4))+'px'
    }
    const observer=new ResizeObserver(place)
    observer.observe(root);observer.observe(input);observer.observe(bar)
    const plane=input.closest('.wf-plane')
    const camera=new MutationObserver(place)
    if(plane)camera.observe(plane,{attributes:true,attributeFilter:['style']})
    place();update()
    return ()=>{abort.abort();observer.disconnect();camera.disconnect();bar.remove();root.classList.remove('wf-format-open')}
  }
  window.studioFormat={render,attach}
})()
