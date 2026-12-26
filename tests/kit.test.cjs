'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')
const {route}=require('../tools/serve.cjs')
const base=path.resolve(__dirname,'..','dist')
const src=file=>fs.readFileSync(path.join(base,file),'utf8')
const main=src('index.html')
const assets=fs.readdirSync(base)
test('エディターのスクリプト、スタイル、アイコン、作例をすべて同梱',()=>{
  const refs=Array.from(main.matchAll(/(?:src|href)="\.\/([^"]+)"/g),m=>m[1])
  const manifest=JSON.parse(src('manifest.webmanifest'))
  refs.push(...manifest.icons.map(i=>i.src.slice(2)),'moon.webp','sw.js')
  for(const item of refs)assert.ok(fs.statSync(path.join(base,item)).size>0,item)
  const ids=Array.from(main.matchAll(/ id="([^"]+)"/g),m=>m[1])
  assert.equal(ids.length,new Set(ids).size)
  for(const file of assets.filter(f=>f.endsWith('.js')))new vm.Script(src(file),{filename:file})
})
test('サブディレクトリでも、オフライン用の一覧に全静的ファイルが入る',()=>{
  const handlers={},prefix='https://example.invalid/sketch/'
  const context={URL,self:{registration:{scope:prefix},addEventListener:(event,callback)=>{handlers[event]=callback}}}
  const urls=vm.runInNewContext(src('sw.js')+'\nurls',context)
  assert.deepEqual([...urls].sort(),assets.filter(f=>f!=='sw.js').map(f=>prefix+f).sort())
  for(const name of ['install','activate','fetch'])assert.equal(typeof handlers[name],'function')
})
function serve(url,method='GET'){
  return new Promise(resolve=>{
    let status,headers
    route({url,method},{writeHead(code,h){status=code;headers=h},end(body){resolve({status,headers,body})}})
  })
}
test('開発用配信はアプリだけを返し、引継ぎ資料を配信しない',async()=>{
  assert.equal((await serve('/')).body.toString(),main)
  for(const name of assets){
    const res=await serve('/'+name+'?test=1')
    assert.equal(res.status,200);assert.deepEqual(res.body,fs.readFileSync(path.join(base,name)))
  }
  assert.equal((await serve('/../README.md')).status,404)
  assert.equal((await serve('/docs/QA.md')).status,404)
  assert.equal((await serve('/','POST')).status,405)
})
