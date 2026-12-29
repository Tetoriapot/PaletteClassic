'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {join}=require('node:path')
const vm=require('node:vm')
const read=name=>readFileSync(join(__dirname,'../dist',name),'utf8')
const fx=vm.runInNewContext(read('filters.js')+';PixelFilters')
const {filterSpecs,menu}=vm.runInNewContext(read('filter-dialog.js')+';({filterSpecs,menu:colorMenuItems()})')
const defaults=kind=>Object.fromEntries(filterSpecs[kind].slice(1).map(([key,,,,value])=>[key,value]))
function transform(kind,p,src,mask){
 const out=new Uint8ClampedArray(src.length)
 fx.color(kind,{...defaults(kind),...p},Uint8ClampedArray.from(src),out,mask)
 return [...out]
}
test('カラーの12項目は選択外、透明画素、半透明のアルファを維持する',()=>{
 assert.equal(menu.filter(Boolean).length,12)
 assert.ok(!menu.some(row=>row?.[1]==='縁取り'))
 const src=[10,54,214,112,63,23,88,255,148,77,81,0]
 for(const kind of Object.keys(filterSpecs).filter(k=>k!=='outline')){
  const result=transform(kind,{foreground:'#ad314b',background:'#0f1333'},src,[255,0,255])
  assert.deepEqual(result.slice(3),src.slice(3),kind)
 }
})
test('明度、コントラスト、ガンマ、入出力レベルと中間調の計算',()=>{
 const src=[0,64,255,237]
 for(const id of ['brightness','gamma','levels','rgb','hsv'])assert.deepEqual(transform(id,{},src),src)
 assert.deepEqual(transform('brightness',{brightness:20},src),[51,115,255,237])
 assert.deepEqual(transform('brightness',{contrast:100},src),[0,0,255,237])
 assert.deepEqual(transform('gamma',{gamma:2},src),[0,128,255,237])
 assert.deepEqual(transform('levels',{black:32,white:160,gamma:2,low:10,high:210},src),[10,110,210,237])
})
test('RGB補正、HSVの色相の回転と彩度・明度、反転、灰色、セピア、2色への着色',()=>{
 const red=[255,0,0,255]
 assert.deepEqual(transform('rgb',{red:-23,green:15,blue:-1},red),[232,15,0,255])
 assert.deepEqual(transform('hsv',{hue:120},red),[0,255,0,255])
 assert.deepEqual(transform('hsv',{hue:-120},red),[0,0,255,255])
 assert.deepEqual(transform('hsv',{saturation:-100,value:-50},red),[128,128,128,255])
 assert.deepEqual(transform('negative',{},red),[0,255,255,255])
 assert.deepEqual(transform('gray',{},red),[76,76,76,255])
 assert.deepEqual(transform('sepia',{},red),[100,89,69,255])
 assert.deepEqual(transform('tint',{foreground:'#ff0000',background:'#0000ff'},[0,0,0,255,255,255,255,73]),[...red,0,0,255,73])
})
test('2値化はしきい値以上を白にし、ポスタリゼーションは成分別、減色は画像全体で色数を制限する',()=>{
 assert.deepEqual(transform('binary',{threshold:80},[79,79,79,111,80,80,80,212]),[0,0,0,111,255,255,255,212])
 assert.deepEqual(transform('poster',{steps:3},[21,143,250,255]),[0,128,255,255])
 const colors=Array.from({length:256},(_,i)=>[i,255-i,i*17%256,255]).flat()
 assert.deepEqual(transform('reduce',{colors:256},colors),colors)
 for(const n of [2,8,37]){
  const out=transform('reduce',{colors:n},colors)
  const palette=new Set()
  for(let i=0;i<out.length;i+=4)palette.add(out.slice(i,i+3).join(','))
  assert.equal(palette.size,n)
  assert.deepEqual(transform('reduce',{colors:n},colors),out)
 }
})
test('縁取りの距離は縦横、斜め、離れた絵、細長い画像と端でも一致する',()=>{
 for(const [w,h] of [[1,9],[13,1],[25,16],[200,7],[3,200]]){
  const src=new Uint8ClampedArray(w*h*4),sites=[]
  for(let i=0;i<w*h;i++)if(i===0||i%31===8){sites.push(i);src[i*4+3]=1}
  const {dist,filled}=fx.distances(src,w,h)
  assert.equal(filled,sites.length)
  for(let i=0;i<w*h;i++){
   const expected=Math.min(...sites.map(j=>(i%w-j%w)**2+(Math.floor(i/w)-Math.floor(j/w))**2))
   assert.equal(dist[i],expected)
  }
 }
})
test('縁取りの太さ、判定元と適用先の分離、切り抜き、選択範囲、リセット',()=>{
 const ref=new Uint8ClampedArray(7*7*4),src=ref.slice(),out=ref.slice(),mask=new Uint8Array(49).fill(255)
 ref[24*4+3]=120;src.set([44,88,55,213],24*4);mask[25]=0
 const field=fx.distances(ref,7,7)
 const pixel=i=>[...out.slice(i*4,i*4+4)]
 function draw(width,cut){fx.outline({width,color:'#12ab34',cut},src,out,mask,field)}
 draw(2,true)
 assert.deepEqual(pixel(24),[0,0,0,0])
 assert.deepEqual(pixel(25),[0,0,0,0])
 assert.deepEqual(pixel(26),[18,171,52,255])
 assert.deepEqual(pixel(27),[0,0,0,0])
 draw(1,false)
 assert.deepEqual(pixel(26),[0,0,0,0])
 assert.deepEqual(pixel(24),[44,88,55,213])
 assert.deepEqual(pixel(16),[18,171,52,255])
 assert.equal(ref[24*4+3],120)
 for(const alpha of [0,255]){
  const solid=new Uint8ClampedArray(src.length).fill(alpha)
  fx.outline({width:2,color:'#ff0000',cut:true},src,out,mask,fx.distances(solid,7,7))
  assert.deepEqual(out,src)
 }
})

test('カラーの確定前は表示合成だけを差し替え、オフとキャンセルで元に戻す',()=>{
 const original={data:Uint8ClampedArray.of(10,60,180,255)}
 const active={name:'絵',visible:true,opacity:60,mode:'multiply',c:original}
 const layers=[{visible:true,opacity:100,mode:'source-over',c:'背景'},active,
  {visible:false,opacity:100,c:'非表示'},{visible:true,opacity:100,mode:'screen',c:'光'}]
 const draws=[],composite={
  clearRect(){draws.length=0},
  drawImage(image){draws.push([image,this.globalAlpha,this.globalCompositeOperation])}
 }
 const canvas={isConnected:true,getContext:()=>({putImageData(image){canvas.pixels=[...image.data]}})}
 const toggle={checked:true},actions={replaceChildren(){}}
 const elements={'fx-image':canvas,'fx-preview':toggle,'fx-scope':{},'fx-error':{},yes:{},form:{},cancel:{before(){}},actions}
 let tick,close,zoomUpdates=0,previews=0
 const app=read('app.js')
 const flatten=app.slice(app.indexOf('function flatten('),app.indexOf('function firstMarkPatch('))
 vm.runInNewContext(flatten+read('filter-dialog.js')+";filterDialog('negative')",{
  W:1,H:1,active,layers,composite,zoomContext:{},drawZoom(){zoomUpdates++},
  window:{refreshPreview(){previews++}},PixelFilters:fx,S:{},pathDraft:null,region:null,
  editable:()=>true,entire:()=>({parts:[{pix:original}]}),
  ImageData:class{data=new Uint8ClampedArray(4)},
  $:id=>elements[id],icon:()=>'',modal(){},document:{createElement:()=>({setAttribute(){},remove(){}})},
  content:{querySelectorAll:()=>[],replaceChildren(){}},
  dialog:{open:true,classList:{add(){},remove(){}},addEventListener(type,fn){if(type==='close')close=fn}},
  requestAnimationFrame(fn){tick=fn;return 1},cancelAnimationFrame(){tick=null}
 })
 const expected=source=>[['背景',1,'source-over'],[source,.6,'multiply'],['光',1,'screen']]
 tick()
 assert.deepEqual(draws,expected(canvas))
 assert.deepEqual(canvas.pixels,[245,195,75,255])
 toggle.checked=false;toggle.onchange();tick()
 assert.deepEqual(draws,expected(original))
 assert.deepEqual(canvas.pixels,[10,60,180,255])
 toggle.checked=true;toggle.onchange();tick()
 assert.deepEqual(draws,expected(canvas))
 toggle.checked=false;toggle.onchange();close()
 assert.equal(tick,null)
 assert.deepEqual(draws,expected(original))
 assert.deepEqual([...active.c.data],[10,60,180,255])
 assert.equal(zoomUpdates,4);assert.equal(previews,4)
})
