import {binding,connect,hash} from './codex-quelle.mjs'
import {names} from './codex-agenten.mjs'

// Nur eine aktuelle Momentaufnahme. Kein Polling-Eintrag im Ereignisprotokoll.
export function monitor(){
  let b
  try{b=binding()}catch{return ()=>({link:'error'})}
  if(!b)return ()=>({link:'off'})
  let client,contact=0,next=0,busy=false,view={link:'starting'}
  const turns=new Map()

  function stop(reason){
    const old=client
    client=undefined
    turns.clear()
    next=reason==='off'?0:Date.now()+15000
    view={link:reason}
    old?.close()
  }
  async function snapshot(cp,{threadId,updated,active}){
    const cached=turns.get(threadId)
    let timing=cached?.timing
    // Ein gerade angelegter Agent kann beim ersten Abruf noch keine Runde
    // oder nur einen Start ohne Ende haben. Nur abgeschlossene Runden puffern.
    if(!timing?.finished||updated!==cached.updated||active!==cached.active||Date.now()-cached.checked>=14000){
      const turn=await cp.turn(threadId).catch(()=>({}))
      timing={running:false,begin:null,end:null,finished:null,...turn}
      if(cp===client)turns.set(threadId,{timing,updated,active,checked:Date.now()})
    }
    return {updated,active,...timing}
  }
  async function poll(){
    if(!client){
      view={link:'starting',agentLink:'starting',agents:[]}
      const fresh=connect(b,()=>{if(client===fresh)stop('error')})
      client=fresh
      await fresh.init()
    }
    const cp=client
    const row=await cp.main()
    if(!row)return stop('missing')
    const [main,list]=await Promise.all([snapshot(cp,row),cp.agents().catch(()=>null)])
    const aliases=names(b)
    const agents=[],rows=list?.rows||[]
    // Begrenzte Zahl gleichzeitiger Anfragen auch bei vielen alten Mitarbeitern.
    for(let i=0;i<rows.length&&client===cp;i+=8){
      agents.push(...await Promise.all(rows.slice(i,i+8).map(async row=>{
        const seat='s-'+hash(row.threadId)
        return {id:aliases.get(seat)||seat,parent:'codex',...await snapshot(cp,row)}
      })))
    }
    if(client!==cp)return
    const current=new Set([row.threadId,...rows.map(t=>t.threadId)])
    for(const id of turns.keys())if(!current.has(id))turns.delete(id)
    view={link:'connected',checked:Date.now(),...main,agentLink:list?'connected':'error',
      agents,agentsMore:list?.more||false}
    next=Date.now()+4500
  }
  function step(){
    const now=Date.now()
    if(now-contact>80000){if(client)stop('off');return}
    if(busy||now<next)return
    busy=true
    poll().catch(()=>stop('error')).finally(()=>{busy=false})
  }
  const timer=setInterval(step,1200).unref()
  const close=()=>{clearInterval(timer);stop('off')}
  process.once('exit',close)
  const check=()=>{
    if(contact&&Date.now()-contact>80000&&client)stop('off')
    contact=Date.now()
    step()
    return view
  }
  check.close=()=>{process.removeListener('exit',close);close()}
  check.usage=async()=>{
    const current=check(),cp=client
    if(!cp||current.link!=='connected'||Date.now()-current.checked>20000)return {connected:false}
    try{
      const sample=await cp.usage()
      if(client!==cp||view.link!=='connected')return {connected:false}
      return {connected:true,...sample}
    }catch{return {connected:false}}
  }
  return check
}
