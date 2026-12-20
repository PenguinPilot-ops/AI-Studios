// Geometry is expressed in Canvas coordinates, including when zoomed.
;(()=>{
  function bounds(cards,pad=0){
    const x=Math.min(...cards.map(n=>n.x))-pad,y=Math.min(...cards.map(n=>n.y))-pad
    return {x,y,width:Math.max(...cards.map(n=>n.x+n.width))+pad-x,height:Math.max(...cards.map(n=>n.y+n.height))+pad-y}
  }
  function align(cards,mode){
    const group=bounds(cards), maxW=Math.max(...cards.map(n=>n.width)), maxH=Math.max(...cards.map(n=>n.height))
    const cols=Math.ceil(Math.sqrt(cards.length)),vertical=mode==='spaceY'||mode==='column'
    const axis=vertical?'y':'x',dim=vertical?'height':'width'
    const ordered=cards.slice().sort((a,b)=>a[axis]-b[axis]||a[vertical?'x':'y']-b[vertical?'x':'y'])
    let cursor=group[axis]
    const space=Math.max(0,(group[dim]-cards.reduce((sum,n)=>sum+n[dim],0))/(cards.length-1))
    return ordered.map((n,i)=>{
      let {x,y,width,height}=n
      switch(mode){
        case 'left':x=group.x;break
        case 'cx':x=group.x+(group.width-width)/2;break
        case 'right':x=group.x+group.width-width;break
        case 'top':y=group.y;break
        case 'cy':y=group.y+(group.height-height)/2;break
        case 'bottom':y=group.y+group.height-height;break
        case 'width':width=maxW;break
        case 'height':height=maxH;break
        case 'grid':x=group.x+(i%cols)*(maxW+32);y=group.y+Math.floor(i/cols)*(maxH+32);break
        case 'row':y=group.y;x=cursor;cursor+=width+32;break
        case 'column':x=group.x;y=cursor;cursor+=height+32;break
        case 'spaceX':x=cursor;cursor+=width+space;break
        case 'spaceY':y=cursor;cursor+=height+space;break
      }
      return {...n,x:Math.round(x),y:Math.round(y),width,height}
    })
  }
  function move(n,dx,dy,other,snap,magnet,zoom){
    return ['x','y'].map((key,i)=>{
      const size=i?'height':'width'
      const raw=n[key]+(i?dy:dx)
      let best=snap?Math.round(raw/20)*20:raw,gap=7/zoom
      if(magnet)for(const obj of other)for(const f of [0,.5,1])for(const g of [0,.5,1]){
        const v=obj[key]+obj[size]*f-n[size]*g
        if(Math.abs(v-raw)<gap){gap=Math.abs(v-raw);best=v}
      }
      return Math.round(best)-n[key]
    })
  }
  function exportPNG({doc,elements,edges,selection,view,warn}){
    const dialog=document.createElement('dialog')
    dialog.className='wf-export'
    dialog.innerHTML='<form method="dialog"><h2>Als PNG exportieren</h2><label>Bereich<select name="area"><option value="picked">Auswahl</option><option value="screen">Sichtbarer Ausschnitt</option><option value="all">Ganze Tafel</option></select></label><label>Auflösung<select name="scale"><option value="1">1 ×</option><option value="2">2 ×</option></select></label><label><input type="checkbox" name="hide">Text ausblenden</label><p>Vereinfachte Ansicht mit bis zu 6144 Pixeln pro Seite. Dateien und Webseiten bleiben als Karten sichtbar.</p><div><button value="close">Abbrechen</button><button type="button">PNG speichern</button></div></form>'
    document.body.append(dialog)
    const form=dialog.firstChild
    if(!selection.length){form.area.firstChild.disabled=true;form.area.value='screen'}
    dialog.onclose=()=>dialog.remove()
    dialog.showModal()
    const save=form.querySelector('[type=button]')
    save.onclick=async()=>{
      save.disabled=true
      try{
        const picked=form.area.value==='picked',screen=form.area.value==='screen',hide=form.hide.checked
        const cards=picked?selection:doc.nodes
        if(!cards.length)throw Error('Keine Karten auf der Tafel.')
        const b=screen?view:bounds(cards,30)
        const scale=Math.min(+form.scale.value,6144/Math.max(b.width,b.height),Math.sqrt(18e6/(b.width*b.height)))
        const canvas=document.createElement('canvas')
        canvas.width=Math.max(1,Math.ceil(b.width*scale));canvas.height=Math.max(1,Math.ceil(b.height*scale))
        const c=canvas.getContext('2d')
        c.fillStyle='#141328';c.fillRect(0,0,canvas.width,canvas.height)
        c.scale(scale,scale);c.translate(-b.x,-b.y)
        const chosen=new Set(cards.map(n=>n.id))
        const visible=cards.filter(n=>n.x<=b.x+b.width&&n.y<=b.y+b.height&&n.x+n.width>b.x&&n.y+n.height>b.y)
        async function card(n){
          const el=elements.get(n.id)
          const {x,y,width:w,height:h}=n
          c.save();c.translate(x,y)
          if(n.studioStroke){
            const s=n.studioStroke,[u,v]=n.studioViewBox||[w,h]
            c.scale(w/u,h/v);c.lineJoin=c.lineCap='round';c.lineWidth=s.width;c.strokeStyle=s.color
            c.beginPath();for(const p of s.points)c.lineTo(...p)
            c.lineTo(...s.points.at(-1));c.stroke();c.restore();return
          }
          c.beginPath();c.roundRect(0,0,w,h,n.studioKind==='bubble'?h/2:8)
          c.fillStyle=n.type==='group'?'#27223b':'#302544';c.fill()
          c.strokeStyle=el.style.getPropertyValue('--tone')||'#958cff';c.lineWidth=2;c.stroke();c.clip()
          const source=el.querySelector('img[data-src]')
          if(source){
            const im=new Image()
            im.src=source.dataset.src
            await im.decode()
            const available=n.studioCaption&&!hide?h*.68:h
            const f=Math.min(w/im.width,available/im.height)
            c.drawImage(im,(w-im.width*f)/2,(available-im.height*f)/2,im.width*f,im.height*f)
            if(!hide&&n.studioCaption)c.translate(0,available)
          }
          if(!hide&&(!source||n.studioCaption)){
            const label=el.querySelector('.wf-text')
            const text=label?[...label.children].map(it=>it.textContent).join('\n'):n.file||n.url||''
            const size=Number(n.studioFontSize)||17
            c.font='600 '+size+'px Segoe UI, sans-serif';c.fillStyle=n.studioTextColor||'#f3f1ff'
            let y=size+12
            const write=line=>{if(n.type==='group')c.textAlign='center';c.fillText(line,n.type==='group'?w/2:13,y);y+=size*1.35}
            for(const line of text.split('\n')){
              let row=''
              for(const word of line.split(' ')){
                if(row&&c.measureText(row+word).width>w-26){write(row);row=''}
                row+=word+' '
              }
              write(row)
              if(y>h+size)break
            }
          }
          c.restore()
        }
        for(const n of visible)if(n.type==='group')await card(n)
        for(const e of doc.edges){
          if(picked&&(!chosen.has(e.fromNode)||!chosen.has(e.toNode)))continue
          const g=edges.get(e.id),[path,,tip,label]=g.children
          c.strokeStyle=c.fillStyle=g.style.color;c.lineWidth=3
          c.stroke(new Path2D(path.getAttribute('d')));c.fill(new Path2D(tip.getAttribute('d')))
          if(!hide&&label){c.font='16px Segoe UI';c.fillText(label.textContent,+label.getAttribute('x'),+label.getAttribute('y'))}
        }
        for(const n of visible)if(n.type!=='group')await card(n)
        const blob=await new Promise(resolve=>canvas.toBlob(resolve))
        if(!blob)throw Error()
        if(!dialog.open)return
        const link=document.createElement('a')
        link.href=URL.createObjectURL(blob);link.download='AI Studios - Workflow.png';link.click()
        setTimeout(()=>URL.revokeObjectURL(link.href),30000);dialog.close()
      }catch{dialog.close();warn('Export fehlgeschlagen. Prüfe, ob die Bilddateien verfügbar sind.')}
    }
  }
  window.workflowTools={align,bounds,move,exportPNG}
})()
