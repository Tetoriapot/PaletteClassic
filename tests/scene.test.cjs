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
test('画像を取得できない層があれば、再読込できないPCLを出力しない',async()=>{
 const app=editor();await app.restore(fixture,true)
 app.layers[2].c.toDataURL=()=>'data:,'
 await assert.rejects(app.serialize(true),/書き出せません/)
 app.layers[0].ctx.isContextLost=()=>true
 await assert.rejects(app.serialize(true),/読み取れません/)
})
test('ブラシ登録とパレットは破損した項目だけ初期値で補う',()=>{
 const src=read('dist/app.js')
 const app=vm.runInNewContext(extract(src,'const chips=','let storedPrefs')+'\n;({readPrefs,S})')
 app.readPrefs({size:37,density:0,presets:[null,['<img>',10],[1,256],[],[512,0],null,[37,122]],
  pressureSize:false,pressureDensity:true,curve:0.5,chips:[{},'#ffcccc'],color:1,minSize:-1})
 assert.deepEqual(JSON.parse(JSON.stringify(app.S.presets)),[[3,255],[6,255],[12,255],[9,255],[512,0],[1,255],[37,122]])
 assert.deepEqual([app.S.chips[0],app.S.chips[1],app.S.chips.length,app.S.color],['#212338','#ffcccc',24,'#3756bd'])
 assert.deepEqual([app.S.size,app.S.density,app.S.minSize,app.S.curve,app.S.pressureSize,app.S.pressureDensity],
  [37,0,.12,.5,false,true])
})
test('レイヤーの選択を自動保存に反映し、履歴やPNGキャッシュを変えない',async()=>{
 const app=editor();await app.restore(fixture,true)
 const layer=app.layers[2]
 layer.backup='cached'
 let saves=0
 Object.assign(app,{revision:1,ready:true,gesture:null,isExample:false,showLayers(){},queueSave(){saves++}})
 vm.runInContext(extract(read('dist/app.js'),'function selectLayer(','function drawable('),app)
 app.selectLayer(layer);app.selectLayer(layer)
 assert.equal((await app.serialize(true)).selected,2)
 assert.equal(saves,1);assert.equal(app.revision,2);assert.equal(layer.backup,'cached')
})
test('古い保存要求で新しい作品を上書きせず、同じ編集番号では保存を重複させない',async()=>{
 const pending=[],writes=[]
 const app={ready:true,gesture:null,revision:2,epoch:1,writeSeq:0,savingRevision:null,
  status(){},toast:assert.fail,serialize:()=>new Promise(resolve=>pending.push(resolve)),
  db:{transaction(){
   const tx={objectStore:()=>({put:doc=>writes.push(doc)})}
   queueMicrotask(()=>tx.oncomplete())
   return tx
  }},latestSaved:0}
 vm.runInNewContext(extract(files,'async function saveLocal(','function queueSave('),app)
 const old=app.saveLocal()
 await app.saveLocal()
 assert.equal(pending.length,1)
 app.revision++;app.epoch++
 const current=app.saveLocal()
 pending[1]('新');await current
 pending[0]('旧');await old
 assert.deepEqual(writes,['新']);assert.equal(app.latestSaved,3)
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
test('ペン接触中だけ指の操作を抑え、ペンとマウスの入力は保つ',()=>{
 const view=read('dist/view.js')
 const app={penPointer:null,clamp:(v,a,b)=>Math.min(b,Math.max(a,v))}
 vm.runInNewContext(extract(view,'function rejectPalm(','for(const type of')+
  extract(view,'function pressure(','function beginDraw('),app)
 const blocked=(type,pointerType,touchType)=>{
  let prevented=false,stopped=false
  app.rejectPalm({type,pointerType,changedTouches:[{touchType}],cancelable:true,
   preventDefault(){prevented=true},stopPropagation(){stopped=true}})
  return prevented&&stopped
 }
 assert.equal(blocked('pointerdown','touch'),false)
 app.penPointer=9
 for(const type of ['pointerdown','click','touchstart'])assert.ok(blocked(type,'touch'))
 assert.equal(blocked('touchstart',undefined,'stylus'),false)
 for(const pointerType of ['pen','mouse'])assert.equal(blocked('pointerdown',pointerType),false)
 for(const pointerType of ['touch','mouse','pen']){
  assert.equal(app.pressure({pointerType,pressure:.25}),pointerType==='pen'?.25:1)
 }
})
