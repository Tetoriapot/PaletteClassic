'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {join}=require('node:path')
const vm=require('node:vm')
const read=name=>readFileSync(join(__dirname,'../dist',name),'utf8')
const app=read('app.js'),preferences=read('preferences.js')
function section(text,start,end){
 const a=text.indexOf(start),b=text.indexOf(end,a)
 assert.ok(a>=0&&b>a)
 return text.slice(a,b)
}
function editor(input){
 const state={S:{},storedPrefs:{environment:input}}
 vm.createContext(state)
 vm.runInContext(section(preferences,'const environmentDefaults','function eraserLabel'),state)
 return state
}
test('新しい設定がない端末では従来の初期値を使い、不正な値だけを除く',()=>{
 const base=editor().S.environment
 assert.deepEqual([base.grid,base.pixelGrid,base.center,base.startBlank,base.undoCount],[false,false,false,false,60])
 const env=editor({gridWidth:0,gridHeight:16,gridColor:'red',centerColor:'#abc123',pixelZoom:0,
  grid:'false',undoCount:201,startWidth:4096,startHeight:4096,eraser:'toString'}).S.environment
 assert.deepEqual({...env},{...base,gridHeight:16,centerColor:'#abc123'})
 const prefs=vm.runInNewContext(section(app,'const chips=','let storedPrefs')+';({S,readPrefs})')
 prefs.readPrefs({soft:true,smooth:true,correction:21,pressureSize:false,pressureDensity:false,
  colorMode:'extended',paletteHue:360,presets:[[37,122]]})
 const s=prefs.S
 assert.deepEqual([s.soft,s.smooth,s.correction,s.pressure,s.colorMode,s.paletteHue,...s.presets[0]],
  [true,true,0,false,'extended',null,37,122])
})
test('形状、パレット、筆圧は初期状態で開き、保存値が不正な項目だけ開いた状態に戻す',()=>{
 const {S,readPrefs}=vm.runInNewContext(section(app,'const chips=','let storedPrefs')+';({S,readPrefs})')
 readPrefs({presets:[[37,122]]})
 assert.deepEqual({...S.collapsed},{shapes:false,swatches:false,pressureSummary:false})
 readPrefs({collapsed:{shapes:true,swatches:'true',pressureSummary:true,other:true}})
 assert.deepEqual({...S.collapsed},{shapes:true,swatches:false,pressureSummary:true})
 assert.deepEqual([...S.presets[0]],[37,122])
})
test('見出しごとに表示と読み上げの状態を切り替え、起動時は設定を書き込まない',()=>{
 const {S,readPrefs}=vm.runInNewContext(section(app,'const chips=','let storedPrefs')+';({S,readPrefs})')
 readPrefs({collapsed:{swatches:true}})
 const ids=Object.keys(S.collapsed)
 const panels=Object.fromEntries(ids.map(id=>[id,{}]))
 const buttons=ids.map(id=>({getAttribute:key=>key==='aria-controls'?id:null,setAttribute(k,v){this[k]=v}}))
 const saved=[]
 const state={S,$:id=>panels[id],document:{querySelectorAll:()=>buttons},prefs:()=>saved.push({...S.collapsed})}
 vm.runInNewContext(section(app,"for(const button of document.querySelectorAll('aside .fold'))",'function meter('),state)
 function check(){
  for(const [i,id] of ids.entries()){
   assert.equal(panels[id].hidden,S.collapsed[id])
   assert.equal(buttons[i]['aria-expanded'],String(!panels[id].hidden))
  }
 }
 check()
 assert.equal(saved.length,0)
 for(const button of buttons){button.onclick();check()}
 assert.deepEqual(saved,[
  {shapes:true,swatches:true,pressureSummary:false},
  {shapes:true,swatches:false,pressureSummary:false},
  {shapes:true,swatches:false,pressureSummary:true}
 ])
})
test('表示モードはライトが初期値。既読の更新情報と配色を復元し、ブラシや背景色を保持する',()=>{
 const {S,readPrefs}=vm.runInNewContext(section(app,'const chips=','let storedPrefs')+';({S,readPrefs})')
 readPrefs({theme:'invalid',seenRelease:{},presets:[[37,122]]})
 assert.deepEqual([S.theme,S.seenRelease],['light',''])
 readPrefs({theme:'dark',seenRelease:'previous'})
 const button={setAttribute(name,value){this[name]=value}},root={dataset:{}}
 const state={S,environmentDefaults:editor().S.environment,document:{documentElement:root,querySelector:()=>({})},
  stage:{style:{}},$:()=>button,icon:name=>name,prefs(){}}
 S.environment={...state.environmentDefaults}
 vm.runInNewContext(section(preferences,'function workspaceBackground(','function updateTitle('),state)
 assert.deepEqual([root.dataset.theme,S.seenRelease,button.innerHTML,button['aria-label']],['dark','previous','sun','ライトモードに切り替え'])
 assert.notEqual(state.stage.style.backgroundColor,S.environment.background)
 button.onclick()
 assert.equal(state.stage.style.backgroundColor,state.environmentDefaults.background)
 S.environment.background='#456789'
 button.onclick()
 assert.equal(state.stage.style.backgroundColor,'#456789')
 assert.deepEqual([...S.presets[0]],[37,122])
})
test('筆圧S・Aは独立し、両方オフで筆圧を止める。7枠は変えない',()=>{
 const state={S:{presets:[[37,122]]}}
 vm.runInNewContext(section(app,'function settings(','function newCanvas(')+
  section(app,'function setPressureTargets(', "for(const k of ['pressureSize','pressureDensity'])$(k).onchange"),state)
 for(const size of [false,true])for(const alpha of [false,true]){
  state.setPressureTargets(size,alpha)
  const cfg=state.settings()
  assert.deepEqual([cfg.pressure,cfg.pressureSize,cfg.pressureDensity],[size||alpha,size,alpha])
  assert.deepEqual(cfg.presets,[[37,122]])
 }
})
test('拡張パレットの150色は重複せず、色相を変えても明度と彩度の並びを保つ',()=>{
 const context={}
 vm.runInNewContext(section(app,'const toHex=','function setColor(')+section(app,'function shadeColor(','function colorGrid('),context)
 for(let h=0;h<360;h+=12){
  const colors=Array.from({length:150},(_,i)=>context.shadeColor(h,i%10,Math.floor(i/10)))
  assert.equal(new Set(colors).size,150)
  for(const c of colors)assert.match(c,/^#[0-9a-f]{6}$/)
 }
 assert.equal(context.shadeColor(0,0,0),'#ffe5e5')
 assert.equal(context.shadeColor(0,9,14),'#1e1919')
 assert.equal(context.shadeColor(240,0,7),'#0f0fff')
})
test('倍率の増減は100%で区切り、指定がなければ従来の1.25倍を使う',()=>{
 const old=editor()
 assert.equal(old.zoomStep(1,1),1.25)
 assert.equal(old.zoomStep(1,-1),.8)
 const {zoomStep}=editor({customZoom:true,zoomLow:25,zoomHigh:100})
 assert.deepEqual([zoomStep(.9,1),zoomStep(1,1),zoomStep(1.5,-1),zoomStep(1,-1)],[1,2,1,.75])
})
test('グリッド表示は作品と独立し、しきい値で1pxの線を追加する',()=>{
 const s=editor({grid:true,gridWidth:4,gridHeight:6,pixelGrid:true,center:true})
 const lines=[]
 const ctx={clearRect(){},save(){},scale(){},translate(){},rotate(){},beginPath(){},rect(){},clip(){},
  moveTo(x,y){lines.push([x,y])},lineTo(){},stroke(){},restore(){}}
 const overlay={getContext:()=>ctx}
 Object.assign(s,{W:10,H:8,stage:{clientWidth:120,clientHeight:80},window:{devicePixelRatio:2},
  V:{z:7,x:5,y:1,a:Math.PI/2,flip:true},$:id=>{assert.equal(id,'gridOverlay');return overlay}})
 vm.runInContext(section(preferences,'function renderGrid(','function gridMenuItems('),s)
 s.renderGrid()
 assert.deepEqual(lines,[[4,0],[8,0],[0,6],[5,0],[0,4]])
 assert.deepEqual([overlay.width,overlay.height],[240,160])
 lines.length=0;s.V.z=8;s.renderGrid()
 assert.equal(lines.length,5+9+7)
 s.S.environment.grid=s.S.environment.center=false
 s.V.z=7.99;s.renderGrid();assert.equal(overlay.hidden,true)
})
test('消しゴムの塗りつぶしは参照先を切り替えても選択層だけを消す。透明部分の再消去は履歴に残さない',()=>{
 const source=Uint8ClampedArray.from([5,10,15,255, 5,10,15,255, 5,10,15,255])
 const merged=source.slice();merged[8]=100
 for(const eraseActive of [true,false]){
  const s=editor({eraseActive})
  let data=source.slice(),changes=0
  const ctx={getImageData:()=>({data:data.slice()}),putImageData:img=>{data=img.data}}
  Object.assign(s,{W:3,H:1,active:{ctx},composite:{getImageData:()=>({data:merged.slice()})},
   flatten(){},record(){changes++},entire(){},edited(){}})
  Object.assign(s.S,{color:'#123456',density:255})
  vm.runInContext(app.slice(app.indexOf('function bucket(')),s)
  s.bucket(0,0,true);s.bucket(0,0,true)
  assert.deepEqual([data[3],data[7],data[11],changes],[0,0,eraseActive?0:255,1])
  s.bucket(0,0)
  assert.deepEqual([...data.slice(0,4)],[18,52,86,255])
  assert.equal(changes,2)
 }
})
