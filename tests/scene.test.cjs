'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {join}=require('node:path')
const vm=require('node:vm')
const read=file=>fs.readFileSync(join(__dirname,'..',file),'utf8')
function extract(source,start,end){
 const a=source.indexOf(start), b=source.indexOf(end,a)
 assert.ok(a>=0&&b>a,'対象の関数が見つかりません。抽出範囲を確認してください。')
 return source.slice(a,b)
}
const files=read('dist/files.js')
const documentCode=extract(files,'function serialize(','async function saveLocal(')+
  extract(files,'function validDims(','function mount(')+
  extract(files,'async function restore(','function background(')
const fixture=JSON.parse(read('fixtures/resize-check.pcl'))
function editor(){
 const state={
   $:()=>({options:[{value:'source-over'},{value:'multiply'}]}),
   int:(x,lo,hi,def)=>Number.isInteger(x)?Math.min(hi,Math.max(lo,x)):def,
   async imageFrom(url){
     // 読み込み手順の確認用にPNGの宣言寸法を使う。画像の復号は実機テストで確認する。
     const png=Buffer.from(url.split(',')[1],'base64')
     assert.equal(png.subarray(1,4).toString(),'PNG')
     return {width:png.readUInt32BE(16),height:png.readUInt32BE(20),url}
   },
   makeLayer(name,locked){
     let data
     return {name,locked,ctx:{drawImage(img){data=img.url}},c:{toDataURL:()=>data}}
   },
   mount(w,h,docName,factory,selected){
     const layers=factory()
     Object.assign(state,{W:w,H:h,docName,layers,active:layers[selected]})
   }
 }
 vm.createContext(state);vm.runInContext(documentCode,state)
 return state
}
test('PCL v1の3層、属性、選択状態とPNG参照が読込・書出しで一致',async()=>{
 const app=editor()
 await app.restore(fixture,true)
 assert.deepEqual(JSON.parse(JSON.stringify(await app.serialize(true))),fixture)
})
test('寸法不一致・異なる版・空レイヤー・過大な作品で現在の絵を置き換えない',async()=>{
 const app=editor();await app.restore(fixture,true)
 const original=app.layers
 for(const diff of [{w:65},{version:999},{layers:[]},{w:4096,h:4096}]) {
   await assert.rejects(()=>app.restore({...fixture,...diff},true))
   assert.equal(app.layers,original)
 }
})
test('左右反転・回転中のズームでも基準点と作品サイズが不変',()=>{
 const view=read('dist/view.js')
 const code=extract(view,'function localPoint(','function fitLevel(')+extract(view,'function zoomTo(','new ResizeObserver')
 const app={W:1920,H:1440,V:{z:.55,x:125,y:14,a:Math.PI/3,flip:true,fit:false},
  fitLevel:()=>.4,clamp:(v,a,b)=>Math.min(b,Math.max(v,a)),updateView(){}}
 vm.createContext(app);vm.runInContext(code,app)
 const cursor={x:-67,y:135},start=app.localPoint(cursor)
 for(const z of [2,4,.25,1.35,1]){
   app.zoomTo(z,cursor);const now=app.localPoint(cursor)
   assert.ok(Math.hypot(start.x-now.x,start.y-now.y)<1e-8)
   assert.equal(app.W,1920);assert.equal(app.H,1440)
 }
})
