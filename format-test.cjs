// Isolated editor harness. No access to real canvases, accounts or chat services.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const path=require('node:path')

async function exercise(browser,width,height){
  const page=await browser.newPage({viewport:{width,height},hasTouch:width<500})
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  page.setDefaultTimeout(3000)
  await page.setContent('<html lang="de"><body style="height:100vh;display:flex"><main class="wf-editor">'+
    '<div class="wf-head"></div><div class="wf-tools"></div><section class="wf-surface">'+
    '<div class="wf-card wf-editing" style="top:90px;left:8%;width:84%;height:130px"><textarea class="wf-input"></textarea></div>'+
    '</section><div class="wf-zoom"></div></main></body></html>')
  for(const name of ['studio.css','editor.css','format.css'])await page.addStyleTag({path:path.join(__dirname,'web',name)})
  await page.addScriptTag({path:path.join(__dirname,'web/format.js')})
  await page.evaluate(()=>{
    const root=document.querySelector('.wf-editor'),input=document.querySelector('textarea')
    input.value='Hallo Herbert\nTitel\nListe'
    const n=window.card={}
    function commit(){
      cleanup()
      input.onblur=null
      n.text=input.value
      const out=document.createElement('span')
      out.className='wf-text'
      studioFormat.render(out,n.text,n)
      root.append(out)
    }
    const cleanup=studioFormat.attach({root,item:n,input,onStyle:fields=>Object.assign(n,fields),commit})
    input.onblur=e=>{if(!e.relatedTarget?.closest('.wf-format'))commit()}
    input.focus();input.setSelectionRange(6,13)
  })
  const bar=page.locator('.wf-format'),input=page.locator('textarea')
  const button=kind=>page.locator('[data-format="'+kind+'"]')
  const click=async kind=>width<500?button(kind).tap():button(kind).click()
  await bar.waitFor()
  const box=await bar.boundingBox()
  assert(box.x>=0&&box.y>=0&&box.x+box.width<=width&&box.y+box.height<=height)
  assert.deepEqual(await input.evaluate(n=>[n.selectionStart,n.selectionEnd]),[6,13])
  await click('bold')
  assert.match(await input.inputValue(),/\*\*Herbert\*\*/)
  await input.press('Control+i')
  assert.match(await input.inputValue(),/\*\*\*Herbert\*\*\*/)
  await input.press('Control+i')
  assert.match(await input.inputValue(),/\*\*Herbert\*\*/)
  await input.press('Control+b')
  assert.equal(await input.inputValue(),'Hallo Herbert\nTitel\nListe')
  await input.press('Control+i')
  await input.press('Control+u')
  await click('strike')
  await click('highlight')
  await click('code')
  assert.match(await input.inputValue(),/\*<u>~~==`Herbert`==~~<\/u>\*/)
  const select=async s=>input.evaluate((n,label)=>{
    const offset=n.value.indexOf(label)
    n.focus();n.setSelectionRange(offset,offset+label.length)
  },s)
  await select('Titel')
  await bar.locator('select').selectOption('2')
  assert.match(await input.inputValue(),/\n## Titel\n/)
  await select('Liste')
  await click('check')
  assert.match(await input.inputValue(),/\n- \[ \] Liste/)
  await click('number')
  assert.match(await input.inputValue(),/\n1\. Liste/)
  await click('bullet')
  assert.match(await input.inputValue(),/\n- Liste/)
  await select('Liste')
  await input.press('Control+k')
  await page.keyboard.insertText('https://example.org/demo')
  assert.match(await input.inputValue(),/\[Liste\]\(https:\/\/example.org\/demo\)/)
  const size=bar.locator('input[type=number]')
  await size.fill('24')
  await size.press('Enter')
  assert.equal(await page.evaluate(()=>card.studioFontSize),24)
  await bar.locator('input[type=color]').evaluate(el=>{
    el.focus();el.value='#bea1ff';el.dispatchEvent(new Event('change'))
  })
  assert.equal(await page.evaluate(()=>card.studioTextColor),'#bea1ff')
  await click('done')
  assert.equal(await bar.count(),0)
  await page.evaluate(()=>{
    const out=document.querySelector('.wf-text')
    if(!out.querySelector('em u s mark code')||!out.querySelector('.wf-h2'))throw Error('Missing styles')
    if(out.querySelector('a').href!=='https://example.org/demo')throw Error('Missing safe link')
    if(out.style.color!=='rgb(190, 161, 255)'||out.style.fontSize!=='24px')throw Error('Wrong style')
    studioFormat.render(out,'[a](javascript:alert(1)) <img src=x onerror=alert()> <SCRIPT>alert(1)</SCRIPT> [auth](https://bad:pw@test.invalid) **ok**',
      {studioFontSize:-500,studioTextColor:'url(http://example.org/)'})
    if(out.querySelector('a,img,script')||!out.querySelector('strong')||out.style.color||out.style.fontSize)throw Error('Unsafe rendering')
    studioFormat.render(out,'Hallo * * unvollständig **')
    if(!out.textContent.includes('unvollständig'))throw Error('Text missing')
  })
  assert.deepEqual(errors,[])
  console.log('OK · Formatierung, Auswahl, Links und Textsicherheit',width+'×'+height)
  await page.close()
}

;(async()=>{
  const browser=await chromium.launch(process.platform==='win32'?{channel:'msedge'}:{})
  try{
    await exercise(browser,1220,860)
    await exercise(browser,365,716)
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1})
