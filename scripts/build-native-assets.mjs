import { readdir, readFile, mkdir, cp, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { RULE_VERSION } from '../src/rules/versions.js'
import { SOLVER_INDEX_VERSION } from '../src/solver/solver-index.js'
const revision = execFileSync('git',['rev-parse','HEAD']).toString().trim()
const sha = data => createHash('sha256').update(data).digest('hex')
const files=[]
async function collect(dir) {
  for(const item of await readdir(dir,{withFileTypes:true})) {
    if(dir==='generated' && item.name==='quest-matrix')continue
    if(item.name.startsWith('.') || item.name === 'native-data-manifest.json') continue
    const path=`${dir}/${item.name}`
    if(item.isDirectory()) await collect(path)
    else if(item.name.endsWith('.json')) {const data=await readFile(path); files.push({path,size:data.length,sha256:sha(data)})}
  }
}
await collect('src/data');await collect('generated');files.sort((a,b)=>a.path.localeCompare(b.path))
const manifest={format:1,runtime:1,ruleVersion:RULE_VERSION,solverVersion:SOLVER_INDEX_VERSION,id:sha(JSON.stringify(files)),revision,generatedAt:new Date().toISOString(),files}
let matrix
try{const data=await readFile('generated/quest-matrix/index.json');matrix={path:'generated/quest-matrix/index.json',size:data.length,sha256:sha(data)}}catch{}
await writeFile('generated/native-data-manifest.json',JSON.stringify({...manifest,...(matrix?{matrix}: {})})+'\n')
if(process.argv.includes('--manifest-only'))process.exit(0)
const noUpdate=process.argv.includes('--no-update')
let dest='native/site'
for(let i=0;i<process.argv.length;i++){const arg=process.argv[i];if(arg.startsWith('--out='))dest=arg.slice(6);else if(arg==='--out')dest=process.argv[++i]}
await mkdir(dest,{recursive:true})
for(const name of ['index.html','glossary.html','formation.html','src','generated']) await cp(name,`${dest}/${name}`,{recursive:true,filter:source=>!source.includes('/.atlas-raw')&&!source.includes('/.snapshot-staging')&&!source.endsWith('.test.js')&&!source.includes('generated/quest-matrix')})
try{await cp('game-protocol.json',`${dest}/game-protocol.json`)}catch(error){if(error.code!=='ENOENT')throw error}
await mkdir(`${dest}/native`,{recursive:true})
for(const name of ['tasks.css','host.html','captcha-frame.html','captcha-frame.js'])await cp(`native/${name}`,`${dest}/native/${name}`,{recursive:true})
await cp('native/shared',`${dest}/native/shared`,{recursive:true,filter:source=>!noUpdate||!source.endsWith('software-ui.js')})
let tasks=await readFile('native/tasks.html','utf8')
if(noUpdate)tasks=tasks.replace(/\s*<section class="card software-update"[\s\S]*?<\/section>/,'').replace(/\s*<script type="module" src="\.\/shared\/software-ui\.js"><\/script>/,'')
await writeFile(`${dest}/native/tasks.html`,tasks)
await mkdir(`${dest}/docs`,{recursive:true})
await cp('docs/manual',`${dest}/docs/manual`,{recursive:true})
console.log(`Native assets${noUpdate?' (no software update)':''}: ${files.length} files, ${Math.round(files.reduce((s,f)=>s+f.size,0)/1024/1024)} MiB, ${manifest.id.slice(0,12)} -> ${dest}`)
