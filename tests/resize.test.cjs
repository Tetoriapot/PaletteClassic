'use strict'
// 実ファイルの関数を読み込み、描画先は呼び出し記録に置き換える。
// 実ブラウザの補間画質やストレージの検証は docs/QA.md で行う。
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {join}=require('node:path')
const vm=require('node:vm')
function section(file,from,to){
  const src=readFileSync(join(__dirname,'..','dist',file),'utf8')
  const a=src.indexOf(from),b=src.indexOf(to,a)
  assert.ok(a>=0&&b>a,file+' の関数構成が変わりました。読み込み範囲を点検してください。')
  return src.slice(a,b)
}
const code=[
  section('files.js','function validDims','function mount('),
  section('app.js','const past=[]',"$('undo').onclick"),
  section('resize.js','function swapDimensions','const sizeLabels=')
].join('\n')
function studio(){
 const s={W:64,H:48,display:{width:64,height:48},V:{fit:true},ready:true,gesture:null,
   $:()=>({style:{}}),get changes(){return s.counter},counter:0,
   fit(reset=true){if(reset)s.V.flip=false},updateView(){},toast(){},showSelected(){},edited(){s.counter++},
   newCanvas:(width,height)=>({width,height}),
   ctxOf:c=>({canvas:c,rects:[],beginPath(){},rect(...t){this.rects.push(t)},fill(rule){this.rule=rule},drawImage(...t){this.call=t}})
 }
 s.layers=['背景','線画','確認用'].map((name,i)=>({name,mode:i===1?'multiply':'source-over',opacity:i===1?73:100,visible:i!==2,locked:i===0,backup:'old',c:{width:64,height:48}}))
 s.active=s.layers[1]
 vm.createContext(s);vm.runInContext(code,s)
 return s
}
test('余白と切り抜きの基準は9通り。画像の大きさは維持',()=>{
 const s=studio()
 for(let i=0;i<9;i++){
   const dx=i%3,dy=Math.floor(i/3)
   assert.deepEqual([...s.placement('canvas',84,60,i)],[10*dx,6*dy,64,48])
   assert.deepEqual([...s.placement('canvas',44,36,i)],[-10*dx,-6*dy,64,48])
 }
})
test('画像の拡大縮小は全層が対象。属性、選択、操作履歴を保つ',()=>{
 const s=studio(),before=s.layers
 s.changeDimensions({kind:'scale',w:32,h:24,smooth:false})
 const small=s.layers
 for(let i=0;i<3;i++){
   const l=small[i]
   assert.deepEqual(l.ctx.call,[before[i].c,0,0,32,24])
   for(const key of ['name','mode','opacity','visible','locked'])assert.equal(l[key],before[i][key])
   assert.equal(l.backup,undefined);assert.equal(l.ctx.imageSmoothingEnabled,false)
 }
 assert.equal(s.active,small[1])
 s.changeDimensions({kind:'canvas',w:52,h:44,anchor:4,white:true})
 assert.equal(s.layers[0].ctx.rule,'evenodd')
 assert.deepEqual(s.layers[0].ctx.rects,[[0,0,52,44],[10,10,32,24]])
 assert.equal(s.layers[1].ctx.rule,undefined)
 s.historyStep(false);assert.equal(s.layers,small);assert.equal(s.display.width,32)
 s.historyStep(false);assert.equal(s.layers,before);assert.equal(s.active,before[1])
 s.historyStep(true);s.historyStep(true)
 assert.deepEqual(s.display,{width:52,height:44});assert.equal(s.changes,6)
})
test('無効な寸法やメモリ不足では現在の作品と履歴を保つ',()=>{
 const s=studio(),before=s.layers
 for(const [w,h,count] of [[0,10,1],[1.2,10,1],[4097,10,1],[4096,2048,1],[2048,2048,7]])assert.ok(s.checkDimensions(w,h,count))
 assert.equal(s.checkDimensions(3072,2048,4),'')
 s.ctxOf=()=>null
 assert.throws(()=>s.changeDimensions({kind:'scale',w:40,h:30}))
 assert.equal(s.layers,before);assert.equal(s.changes,0)
 assert.deepEqual(s.display,{width:64,height:48})
})
test('全体表示で左右反転した後に寸法を変えて取り消すと、元の向きに戻る',()=>{
 const s=studio()
 s.V.flip=true
 s.changeDimensions({kind:'canvas',w:80,h:48,anchor:0})
 assert.equal(s.V.flip,false)
 s.historyStep(false)
 assert.equal(s.V.flip,true)
 s.historyStep(true)
 assert.equal(s.V.flip,false)
})
