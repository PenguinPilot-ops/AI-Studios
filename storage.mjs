import fs from 'node:fs'
import {join,dirname} from 'node:path'
import {randomUUID} from 'node:crypto'
import {dir} from './events.mjs'

export function requireValid(ok,status=400,message='Eingabe prüfen.'){
  if(!ok)throw Object.assign(new Error(message), {status})
}

export function locked(name,fn){
  fs.mkdirSync(dir,{recursive:true})
  const path=join(dir,name+'.lock')
  let fd
  try{fd=fs.openSync(path,'wx')}catch(err){
    if(err.code==='EEXIST')requireValid(false,409,'Gerade in Bearbeitung. Bitte erneut laden.')
    throw err
  }
  try{return fn()}finally{fs.closeSync(fd); fs.unlinkSync(path)}
}

export function replace(path,content,before=()=>{}){
  fs.mkdirSync(dirname(path),{recursive:true})
  const temp=join(dirname(path),'.studio-'+randomUUID()+'.tmp')
  try{
    fs.writeFileSync(temp,content,{flag:'wx',mode:0o600,flush:true})
    before()
    fs.renameSync(temp,path)
  }finally{if(fs.existsSync(temp))fs.unlinkSync(temp)}
}
