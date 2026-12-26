'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {join}=require('node:path')
const vm=require('node:vm')
const scope='https://example.invalid/PaletteClassic/'
const read=name=>readFileSync(join(__dirname,'../dist',name))

test('ホーム画面から同じサブディレクトリで起動し、両方向と各アイコンに対応する',()=>{
 const manifest=JSON.parse(read('manifest.webmanifest'))
 assert.equal(new URL(manifest.start_url,scope).href,scope)
 assert.equal(new URL(manifest.scope,scope).href,scope)
 assert.equal(new URL(manifest.id,new URL(scope).origin).href,scope)
 assert.equal(manifest.display,'standalone')
 assert.equal(manifest.orientation,'any')
 const html=read('index.html').toString()
 assert.match(html,/name="apple-mobile-web-app-capable" content="yes"/)
 assert.match(html,/rel="apple-touch-icon" sizes="180x180" href="\.\/apple-touch-icon.png"/)
 for(const {src,sizes} of [...manifest.icons,{src:'./apple-touch-icon.png',sizes:'180x180'}]){
  const png=read(src)
  assert.equal(png.readUInt32BE(0),0x89504e47)
  assert.equal(png.readUInt32BE(16)+'x'+png.readUInt32BE(20),sizes)
 }
})

function worker(){
 const handlers={},removed=[],cached=new Map()
 const self={registration:{scope},clients:{claim(){}},addEventListener:(type,listener)=>{handlers[type]=listener}}
 const cache={addAll:async requests=>{
  for(const request of requests)cached.set(request.url,request.url)
 }}
 const caches={
  open:async()=>cache,
  keys:async()=>['palette-classic:'+scope+':v2','palette-classic:https://example.invalid/other/:v2','another',name],
  delete:async key=>removed.push(key),
  match:async(key,options)=>{assert.equal(options.cacheName,name);return cached.get(key)}
 }
 const name=vm.runInNewContext(read('sw.js')+'\ncacheName',{URL,Request,self,caches,fetch:assert.fail})
 const run=type=>new Promise(resolve=>handlers[type]({waitUntil:resolve}))
 function request(path,method='GET'){
  let result
  handlers.fetch({request:new Request(new URL(path,scope),{method}),respondWith:p=>{result=p}})
  return result
 }
 return {run,request,removed}
}
test('通信断でも起動でき、作品・別サイト・POSTはキャッシュ対象にしない',async()=>{
 const sw=worker()
 await sw.run('install')
 assert.equal(await sw.request('./?home'),scope+'index.html')
 assert.equal(await sw.request('moon.webp'),scope+'moon.webp')
 for(const path of ['file.pcl','photo.png','../index.html','https://other.invalid/PaletteClassic/app.js']){
  assert.equal(sw.request(path),undefined)
 }
 assert.equal(sw.request('app.js','POST'),undefined)
})
test('更新時に削除するのは同じ配信先の旧アプリキャッシュだけ',async()=>{
 const sw=worker()
 await sw.run('activate')
 assert.deepEqual(sw.removed,['palette-classic:'+scope+':v2'])
})
