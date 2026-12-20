import {jobs} from './jobs.mjs'
const [action='list',id,owner,...rest]=process.argv.slice(2)
try{
  const result=jobs(action==='list'?null:{action,id:Number(id),owner,result:rest.join(' ')})
  console.log(JSON.stringify(result.job||result.jobs,null,2))
}catch(e){console.error(e.status?e.message:'Auftragsliste nicht verfügbar.');process.exitCode=1}
