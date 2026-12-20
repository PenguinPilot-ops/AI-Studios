// Started on demand by the desktop launcher. One child owns the loopback
// server. A crash restarts that child, never a conversation or an AI job.
import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {setTimeout as delay} from 'node:timers/promises'

const cwd=fileURLToPath(new URL('../',import.meta.url))
let child,stopping=false
for(const name of ['SIGINT','SIGTERM'])process.on(name,()=>{
  stopping=true
  child?.kill()
})
let tries=0
while(!stopping){
  const start=Date.now()
  child=spawn(process.execPath,['server.mjs',...process.argv.slice(2)],{cwd,windowsHide:true,stdio:'ignore'})
  const code=await new Promise(resolve=>{
    child.once('error',()=>resolve(1))
    child.once('exit',code=>resolve(code))
  })
  if(stopping||code===0||code===73)break
  if(Date.now()-start>30000)tries=0
  if(++tries>6)break
  await delay(Math.min(8000,400*2**(tries-1)))
}
