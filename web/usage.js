// The only persisted browser value is a user-defined budget and its start time.
;(()=>{
  const byId=id=>document.getElementById(id)
  const dialog=byId('budgetDialog'),form=dialog.querySelector('form')
  const format=new Intl.NumberFormat('de-DE',{maximumFractionDigits:1})
  const time=(at,full=false)=>new Date(at).toLocaleString('de-AT',{timeZone:'Europe/Vienna',hour:'2-digit',minute:'2-digit',...(full?{day:'2-digit',month:'2-digit'}:{second:'2-digit'})})
  const key='ai-studios:token-budget:1'
  const value=n=>Number.isFinite(n)?format.format(n):'–'
  let last={},connected=false,polling=false,budget={},edited,quotaKey
  try{budget=JSON.parse(localStorage.getItem(key))||{}}catch{}
  const visibleBudget=()=>budget.start===last.start&&Number.isSafeInteger(budget.amount)&&budget.amount>0?budget.amount:0
  function quota(now){
    const windows=last.windows||[]
    const stale=!connected||!last.limitAt||now-last.limitAt>180000
    const usable=windows.filter(w=>w.reset>now)
    const next=JSON.stringify([usable,stale,last.limitAt])
    if(quotaKey===next)return
    quotaKey=next
    const host=byId('quotaWindows')
    host.replaceChildren()
    const label=byId('quotaLabel')
    label.textContent=stale&&usable.length?'Letzter Stand':'Genutzt'
    label.title=last.limitAt?'Gemeldet um '+time(last.limitAt)+' Uhr (Wien)':''
    if(!usable.length){host.textContent='Nicht verfügbar';return}
    for(const w of usable){
      const row=document.createElement('div')
      row.className='usage-window'
      row.innerHTML='<div class="usage-line"><b></b><strong></strong></div><div class="usage-track"><i></i></div><small></small>'
      row.querySelector('b').textContent=w.minutes===10080?'Woche':w.minutes%60===0?w.minutes/60+' Stunden':w.minutes+' Minuten'
      row.querySelector('strong').textContent=value(w.used)+' %'
      row.querySelector('small').textContent='Reset '+time(w.reset,true)+' · Wien'
      row.querySelector('i').style.width=Math.min(100,w.used)+'%'
      row.classList.toggle('warn',w.used>=80)
      row.classList.toggle('stale',stale)
      host.append(row)
    }
  }
  function draw(){
    const now=Date.now(),s=last.sample,b=visibleBudget()
    const active=connected&&s&&!last.end&&s.at<=now&&now-s.at<60000
    const badge=byId('usageSignal')
    badge.textContent=!connected?(s?'Veraltet':'Offline'):!s?'Wartet':last.end?'Beendet':active?'Live':'Veraltet'
    badge.classList.toggle('fresh',!!active)
    badge.title='Gemeldete Tokenstände des lokalen Codex-Hauptchats. Live bei Meldungen unter 60 Sekunden.'
    byId('usageTask').textContent=last.end?'Letzter Auftrag':'Codex · Hauptchat'
    byId('usageTime').textContent=s?time(s.at):''
    byId('usageTime').title=s?'Letzte Tokenmeldung · '+time(s.at,true)+' · Wien':''
    for(const k of ['Total','Input','Output','Cached'])byId('usage'+k).textContent=value(s?.[k.toLowerCase()])
    const pct=b&&s?100*s.total/b:null
    byId('usageBudgetLabel').textContent=b?(pct===null?'':value(pct)+' % ')+'von '+value(b):'Kein Aufgabenbudget'
    const bar=byId('usageBudgetBar')
    bar.hidden=pct===null
    bar.firstChild.style.width=Math.min(100,pct||0)+'%'
    bar.parentElement.classList.toggle('warn',pct>=80)
    byId('usageEdit').disabled=!last.start||!!last.end
    quota(now)
  }
  byId('usageEdit').onclick=()=>{
    edited=last.start
    form.elements.budget.value=visibleBudget()||''
    dialog.showModal()
    form.elements.budget.focus()
  }
  form.onsubmit=e=>{
    if(e.submitter?.value==='cancel'||edited!==last.start||last.end)return
    budget={start:edited,amount:form.elements.budget.valueAsNumber||0}
    try{localStorage.setItem(key,JSON.stringify(budget))}catch{}
    draw()
  }
  async function poll(){
    if(polling||document.hidden||!byId('board').hidden)return
    polling=true
    try{
      const response=await fetch('/api/usage',{cache:'no-store',signal:AbortSignal.timeout(6000)})
      if(!response.ok)throw Error()
      const current=await response.json()
      connected=current.connected===true
      if(connected){
        if(dialog.open&&(current.start!==edited||current.end))dialog.close()
        last=current
      }
    }catch{connected=false}
    finally{polling=false;draw()}
  }
  setInterval(poll,3000)
  window.addEventListener('studio-workspace',poll)
  document.addEventListener('visibilitychange',poll)
  poll()
})()
