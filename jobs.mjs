import {dir,record} from './events.mjs'
import {locked,replace,requireValid as check} from './storage.mjs'
import fs from 'node:fs'
import {join} from 'node:path'

const path=join(dir,'jobs.json')
const read=()=>fs.existsSync(path)?JSON.parse(fs.readFileSync(path,'utf8')):[]
const stamp=()=>new Date().toISOString()
const text=(s,n)=>{
  check(typeof s==='string' && s.trim() && s.length<=n && !/[\0<>]|https?:|@|sk-|bearer |password|passwort|api.?key|\\|[a-zA-Z0-9_=-]{32}/i.test(s),400,'Bitte kurze Aufgaben ohne private Daten anlegen.')
  return s.trim()
}
export function jobs(change){
  if(!change)return {jobs:read()}
  return locked('jobs',()=>{
    const list=read(), now=stamp()
    let job=list.find(j=>j.id===change.id)
    if(change.action==='create'){
      job={id:(list.at(-1)?.id||0)+1,created:now,role:text(change.role,32),task:text(change.task,450),state:'queued'}
      list.push(job)
    }else{
      check(job,404,'Auftrag nicht gefunden.')
      check(!job.cardId,409,'Dieser Auftrag gehört zum Projektchat.')
      if(['cancel','claim'].includes(change.action)){
        check(job.state==='queued',409,'Dieser Auftrag ist nicht mehr frei.')
        if(change.action==='claim'){
          check(typeof change.owner==='string'&&/^[a-z][a-z0-9-]{0,22}$/.test(change.owner)&&change.owner!=='post')
          job.owner=change.owner
          job.state='working'
        }else job.state='cancelled'
      }else{
        check(['done','stopped'].includes(change.action))
        check(job.state==='working'&&job.owner===change.owner,409,'Keine passende Übernahme gefunden.')
        job.result=text(change.result,144)
        job.state=change.action
      }
    }
    job.updated=now
    replace(path,JSON.stringify(list,null,2))
    if(job.owner){
      const task=('#'+job.id+' · '+job.role+' · '+job.task).replace(/\s+/g,' ').slice(0,84)
      record({id:job.owner,type:job.state==='working'?'start':'end',parent:'codex',state:job.state,task,note:job.result?.replace(/\s+/g,' ')},'local')
    }
    return {jobs:list,job}
  })
}

// Only the server-side runner can accept or complete a project-chat job.
// CLI / MCP and the general jobs API cannot manufacture an acceptance.
export function dispatchJob(change){
  return locked('jobs',()=>{
    const list=read(),now=stamp()
    let job=list.find(j=>j.cardId===change.cardId)
    if(change.state==='queued'){
      if(job){
        check(job.task===change.task,409,'Für diese Karte besteht schon ein anderer Auftrag.')
        return {job,existing:true}
      }
      check(!list.some(j=>j.cardId&&['queued','working'].includes(j.state)),409,'Ein Codex-Auftrag läuft bereits.')
      job={id:(list.at(-1)?.id||0)+1,created:now,role:'Agent - Codex',cardId:change.cardId,
        task:text(change.task,450),state:'queued'}
      list.push(job)
    }else{
      check(job&&['queued','working'].includes(job.state),409,'Kein offener Auftrag.')
      check(['working','failed','stopped','blocked','done','unknown'].includes(change.state))
      if(change.state==='working'){
        check(job.state==='queued',409)
        job.owner='codex'
        job.started=now
      }else{
        check(!['done','blocked'].includes(change.state)||job.state==='working',409)
        job.result=text(change.result,240)
      }
      job.state=change.state
    }
    job.updated=now
    replace(path,JSON.stringify(list,null,2))
    return {job}
  })
}
