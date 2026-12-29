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
test('旧設定の筆圧上限は100％。上下限が逆転した値や数値以外は読み込まない',()=>{
 const src=read('dist/app.js')
 const {S,readPrefs}=vm.runInNewContext(extract(src,'const chips=','let storedPrefs')+'\n;({readPrefs,S})')
 const range=()=>[S.minSize,S.maxSize,S.minDensity,S.maxDensity]
 readPrefs({minSize:.25,minDensity:.2})
 assert.deepEqual(range(),[.25,1,.2,1])
 readPrefs({minSize:.25,maxSize:.75,minDensity:.2,maxDensity:.8})
 assert.deepEqual(range(),[.25,.75,.2,.8])
 readPrefs({minSize:.5,maxSize:.25,minDensity:0,maxDensity:'1'})
 assert.deepEqual(range(),[.5,1,0,1])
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
function zoomSession(){
 const draws=[],clips=[],canvas={width:0,height:0,getContext:()=>ctx}
 const display={style:{},width:1440,height:1440}
 const ctx={canvas,resetTransform(){},scale(){},rotate(){},translate(){},save(){},restore(){},
  getTransform:()=>({a:0,b:-54.4,c:-54.4,d:0,e:930.4,f:518.6}),setTransform(){},
  beginPath(){},rect(...args){clips.push(args)},clip(){},clearRect(){},
  drawImage(source,x,y){assert.equal(source,display);draws.push([x,y,this.imageSmoothingEnabled])}}
 const app={display,W:1440,H:1440,V:{z:27.2,x:0,y:0,a:0,flip:false},window:{devicePixelRatio:2},
  $:id=>{assert.equal(id,'zoomPixels');return canvas},layers:[],composite:{clearRect(){}}}
 vm.runInNewContext(extract(read('dist/app.js'),'let penPatch','function firstMarkPatch(')+
  extract(read('dist/preferences.js'),'function sizeViewport(','function gridMenuItems(')+
  extract(read('dist/view.js'),'function updateZoom(','function updateView('),app)
 return {app,canvas,draws,clips}
}
test('2720%でも表示用キャンバスは画面の大きさに収め、補間せずに合成結果を表示する',()=>{
 const {app,canvas,draws}=zoomSession()
 app.updateZoom(850,779)
 assert.deepEqual([canvas.hidden,canvas.width,canvas.height],[false,1700,1558])
 assert.deepEqual(draws,[[0,0,false]])
 app.V.z=1.25;app.updateZoom(510,1170)
 assert.deepEqual([canvas.width,canvas.height],[1020,2340])
 assert.deepEqual(draws.at(-1),[0,0,false])
 app.V.z=1;app.updateZoom(510,1170);app.flatten()
 assert.ok(canvas.hidden&&canvas.width===0)
 assert.equal(app.display.style.visibility,'')
 assert.deepEqual([app.display.width,app.display.height,draws.length],[1440,1440,2])
})
test('回転・反転した拡大表示で1画素の変更を画面の整数境界まで更新し、別の出力には反応しない',()=>{
 const {app,canvas,clips,draws}=zoomSession()
 app.updateZoom(850,779)
 app.flatten(app.composite,{l:3,t:8,r:4,b:9})
 assert.deepEqual(clips,[[440,301,56,55]])
 app.flatten({clearRect(){}})
 assert.equal(draws.length,2)
 canvas.getContext=()=>null
 app.updateZoom(850,779)
 assert.ok(canvas.hidden)
 assert.equal(app.display.style.visibility,'')
 assert.equal(app.display.style.imageRendering,'pixelated')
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

function penSession(overrides={}){
 const code=read('dist/view.js')
 const completed=[]
 const stage={listeners:{},addEventListener(type,fn){this.listeners[type]=fn},getBoundingClientRect:()=>({}),
  setPointerCapture(id){assert.equal(typeof id,'number');this.captured=true},hasPointerCapture(){return this.captured}}
 const app={stage,performance,ready:true,tool:'pen',active:{},W:100,H:100,penPointer:null,gesture:null,
  touches:new Map(),spaceDown:false,panStart:null,region:null,pathDraft:null,S:{environment:{},size:12},V:{z:1},
  paint:{modes:{pen:'free'}},document:{listeners:{},addEventListener(type,fn){this.listeners[type]=fn},querySelector(){},activeElement:{matches:()=>false}},
  $:()=>({style:{}}),brushFor:()=>({}),meter(){},penDetected(){},renderInk(){},
  locationOnStage:e=>({x:e.clientX,y:e.clientY}),localPoint:p=>p,isInside:()=>true,drawable:()=>true,
  clamp:(x,l,h)=>Math.max(l,Math.min(x,h)),
  FreehandStroke:class{points=[];point(...args){this.points.push(args)}},
  finishInk(g,cancel){if(!cancel)completed.push(g.ink.points)},
  ...overrides
 }
 vm.runInNewContext(extract(code,'function pressure(','function navPoints(')+
  extract(code,'stage.onpointerdown=','function endInput('),app)
 return {stage,completed,app}
}
const penEvent=(clientX,pressure=0)=>({clientX,clientY:12,pointerType:'pen',pointerId:5,button:0,pressure,preventDefault(){}})
const touchPenEvent=(stage,type,x,force,id=12,touchType='stylus')=>{
 let prevented=false
 stage.listeners[type]?.({type,changedTouches:[{identifier:id,clientX:x,clientY:12,touchType,force}],
  cancelable:true,preventDefault(){prevented=true}})
 return prevented
}

test('ペンの開始通知が抜けても、接触中の移動通知から独立した線を復元する',()=>{
 const {stage,completed}=penSession()
 stage.onpointerdown(penEvent(1,.5));stage.onpointerup(penEvent(6))
 stage.onpointermove({...penEvent(11,0),buttons:0})
 stage.onpointermove({...penEvent(16,.4),buttons:1,button:-1,
  getCoalescedEvents:()=>[{...penEvent(12,.2),buttons:1},{...penEvent(14,.3),buttons:1}]})
 stage.onpointerup(penEvent(17))
 assert.deepEqual(completed,[[[1,12,.5],[6,12,.5]],[[12,12,.2],[14,12,.3],[16,12,.4],[17,12,.4]]])
})
test('タッチ通知だけ届くペンでも20画の短い線を描き、離したときの筆圧を次の線に持ち越さない',()=>{
 const {stage,completed,app}=penSession()
 for(let i=1;i<=20;i++){
  touchPenEvent(stage,'touchstart',i,i/20)
  touchPenEvent(stage,'touchend',i+10,0)
  assert.deepEqual(completed.at(-1),[[i,12,i/20],[i+10,12,i/20]])
 }
 assert.equal(completed.length,20);assert.equal(app.penPointer,null)
})
test('ペンとタッチの通知が両方届いても1画。順番が逆でも二重に描かない',()=>{
 for(const touchFirst of [true,false]){
  const {stage,completed}=penSession()
  if(touchFirst)touchPenEvent(stage,'touchstart',3,.3)
  stage.onpointerdown(penEvent(3,.3))
  if(!touchFirst)touchPenEvent(stage,'touchstart',3,.3)
  stage.onpointermove({...penEvent(7,.6),buttons:1})
  assert.ok(touchPenEvent(stage,'touchmove',7,.6))
  stage.onpointerup(penEvent(10));touchPenEvent(stage,'touchend',10,0)
  assert.deepEqual(completed,[[[3,12,.3],[7,12,.6],[10,12,.6]]])
 }
})
test('指、ホバー、キャンセル後の移動、ツール上からの移動をペンの開始と扱わない',()=>{
 const {stage,app,completed}=penSession()
 for(const type of ['touchstart','touchmove','touchend'])assert.equal(touchPenEvent(stage,type,5,.5,3,'direct'),false)
 const move={...penEvent(4,.8),buttons:1}
 stage.onpointermove({...move,buttons:0});stage.onpointermove({...move,pressure:0})
 stage.onpointerup(penEvent(6))
 touchPenEvent(stage,'touchstart',12,.6);touchPenEvent(stage,'touchcancel',15,.1)
 touchPenEvent(stage,'touchmove',18,.5);touchPenEvent(stage,'touchend',22,0)
 stage.onpointerdown(penEvent(3,.35));stage.onpointercancel(penEvent(3))
 stage.onpointermove(move);stage.onpointerup(penEvent(9))
 app.document.listeners.pointerup?.(move)
 app.document.listeners.pointerdown?.({...penEvent(2,.4),target:{}})
 stage.onpointermove(move);stage.onpointerup(penEvent(8))
 assert.deepEqual(completed,[]);assert.equal(app.penPointer,null)
})
test('ペンを離した通知がなくてもホバーや次の接触へ線を伸ばさない',()=>{
 const {stage,completed}=penSession()
 stage.onpointerdown(penEvent(4,.6))
 stage.onpointermove({...penEvent(9,.7),buttons:1})
 stage.onpointermove({...penEvent(25,0),buttons:0})
 touchPenEvent(stage,'touchstart',26,.5)
 touchPenEvent(stage,'touchmove',33,.7)
 touchPenEvent(stage,'touchstart',37,.3,2)
 touchPenEvent(stage,'touchend',52,0,2)
 assert.deepEqual(completed,[[[4,12,.6],[9,12,.7]],[[26,12,.5],[33,12,.7]],[[37,12,.3],[52,12,.3]]])
})
test('開始通知のない移動で図形やバケツ、スポイトを実行しない',()=>{
 for(const [tool,shape] of [['pen','line'],['bucket','free'],['dropper','free'],['text','free'],['select','free']]){
  const {stage,app}=penSession({tool,paint:{modes:{[tool]:shape}}})
  stage.onpointermove({...penEvent(18,.6),buttons:1})
  touchPenEvent(stage,'touchstart',3,.8)
  assert.equal(app.gesture,null)
  assert.equal(app.penPointer,null)
 }
})

function inkSession(){
 const frames=[],areas=[],draws=[],patches=[]
 const active={visible:true,opacity:100,mode:'source-over',c:{},ctx:{
  canvas:{width:100,height:100},
  getImageData:(x,y,w,h)=>({width:w,height:h,data:new Uint8ClampedArray(w*h*4)}),putImageData(){}
 }}
 const patch={}
 const {app,stage}=penSession({
  active,layers:[active],brushFor:()=>({size:1,density:255,aa:false,color:'#000000',pressureDensity:true}),
  newCanvas:()=>patch,ctxOf:canvas=>({canvas,putImageData(img,dx,dy,x,y,w,h){
   patches.push([dx+x,dy+y,w,h,img.data[(img.width*y+x)*4+3]])
  }}),
  composite:{clearRect(...args){areas.push(args)},drawImage(source,...args){draws.push([source===patch,...args])}},
  requestAnimationFrame(cb){frames.push(cb);return frames.length},window:{refreshPreview(){}},
  finishInk(g){app.renderInk(g.ink);g.ink.finish()}
 })
 const src=read('dist/app.js')
 vm.runInContext(read('dist/brush.js')+'\n'+extract(src,'let rendering=','function drawThumbnail('),app)
 return {app,stage,areas,draws,patches,frame:()=>frames.splice(0).forEach(cb=>cb())}
}
test('次のペンの初点を入力中に合成し、前の線の終点と全画面更新の予約を残す',()=>{
 const {app,stage,areas,draws,patches,frame}=inkSession()
 stage.onpointerdown(penEvent(12,.8))
 assert.deepEqual(areas,[[12,12,1,1]])
 stage.onpointerup(penEvent(16))
 stage.onpointerdown(penEvent(51,.6))
 assert.deepEqual(areas.at(-1),[51,12,1,1])
 assert.deepEqual(draws.at(-1),[true,0,0,1,1,51,12,1,1])
 assert.deepEqual(patches,[[0,0,1,1,204],[0,0,1,1,153]])
 frame()
 assert.deepEqual(areas.at(-1),[13,12,4,1])
 assert.deepEqual(draws.at(-1),[false,13,12,4,1,13,12,4,1])
 stage.onpointerup(penEvent(51))
 app.render()
 stage.onpointerdown(penEvent(76,.5))
 assert.deepEqual(areas.at(-1),[76,12,1,1])
 frame()
 assert.deepEqual(areas.at(-1),[0,0,100,100])
})
test('筆圧0で始まった線も最初に画素が変わった時点で合成し、その後の移動はまとめる',()=>{
 const {stage,areas,frame}=inkSession()
 stage.onpointerdown(penEvent(23,0))
 assert.equal(areas.length,0)
 stage.onpointermove(penEvent(23,.5))
 assert.deepEqual(areas,[[23,12,1,1]])
 stage.onpointermove(penEvent(24,.6))
 stage.onpointermove(penEvent(28,.7))
 assert.equal(areas.length,1)
 frame()
 assert.equal(areas.length,2)
 assert.deepEqual(areas.at(-1),[24,12,5,1])
})
test('初点用のキャンバスが使えない場合もレイヤーから合成し、非表示層は描かない',()=>{
 const {app,stage,draws}=inkSession()
 app.ctxOf=()=>null
 app.layers.push({visible:false,opacity:100},{visible:true,opacity:0})
 stage.onpointerdown(penEvent(93,.5))
 assert.deepEqual(draws,[[false,93,12,1,1,93,12,1,1]])
})
test('マウスと指は従来どおりフレーム単位で合成する',()=>{
 for(const pointerType of ['mouse','touch']){
  const {app,stage,areas,patches,frame}=inkSession()
  app.S.finger=true
  const e={...penEvent(13,.2),pointerType}
  stage.onpointerdown(e)
  stage.onpointermove({...e,clientX:15})
  assert.deepEqual(areas,[])
  frame()
  assert.deepEqual(areas,[[13,12,3,1]])
  assert.deepEqual(patches,[])
 }
})
test('同じペンで短い線を20本続けて描く。移動通知がなくても各終点に直前の筆圧が残る',()=>{
 const {stage,completed}=penSession()
 for(let i=0;i<20;i++){
  const p=(i+1)/20
  stage.onpointerdown(penEvent(3,p))
  stage.onpointerup(penEvent(18))
  stage.captured=false;stage.onlostpointercapture(penEvent(18))
  assert.deepEqual(completed[i],[[3,12,p],[18,12,p]])
 }
 assert.equal(completed.length,20)
})
test('まとめて届いた座標と最新位置を順番に描き、同じ位置で離したときは重ねない',()=>{
 const {stage,completed}=penSession()
 stage.onpointerdown(penEvent(4,.25))
 stage.onpointermove({...penEvent(7,.8),getCoalescedEvents:()=>[penEvent(5,.3),penEvent(6,.6)]})
 stage.onpointermove({...penEvent(8,.9),getCoalescedEvents:()=>[penEvent(8,.9)]})
 stage.onpointerup(penEvent(8))
 assert.deepEqual(completed,[[[4,12,.25],[5,12,.3],[6,12,.6],[7,12,.8],[8,12,.9]]])
})
test('入力の中断後は次の線を独立させ、明示的なキャンセルだけを取り消す',()=>{
 const {stage,completed}=penSession()
 stage.onpointerdown(penEvent(2,.2))
 stage.onpointerdown(penEvent(12,.4))
 stage.onlostpointercapture(penEvent(2))
 stage.onpointerup(penEvent(15))
 stage.onpointerdown(penEvent(20,.7))
 stage.captured=false;stage.onlostpointercapture(penEvent(0))
 stage.onpointerdown(penEvent(21,.5))
 stage.onpointercancel(penEvent(22))
 stage.onpointerdown(penEvent(25,.8))
 stage.onpointerup(penEvent(25))
 assert.deepEqual(completed,[[[2,12,.2]],[[12,12,.4],[15,12,.4]],[[20,12,.7]],[[25,12,.8]]])
})
