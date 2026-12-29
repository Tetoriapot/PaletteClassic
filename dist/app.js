'use strict'
const $=id=>document.getElementById(id),clamp=(x,lo,hi)=>Math.min(hi,Math.max(x,lo))
const int=(x,lo,hi,def)=>x===''||!Number.isFinite(+x)?def:clamp(Math.round(+x),lo,hi)
const prefKey='palette-classic.prefs.1'
const chips=['#212338','#50536b','#888da8','#c4c7d9','#edeef6','#fff6ec','#ffdcb8','#ffffff',
'#cf5066','#f4868c','#ff933e','#ffbf38','#f9e17b','#a2cf82','#33ac94','#78cecb',
'#283578','#3756bd','#3485e4','#8bc6fc','#8383df','#a369cf','#d379b7','#89544b']
const presets=[[3,255],[6,255],[12,255],[9,255],[2,255],[1,255],[1,128]]
const defaultBrush={size:12,density:255,aa:true,soft:false,smooth:false,correction:0,pressure:true,pressureSize:true,pressureDensity:false,minSize:.12,maxSize:1,minDensity:.1,maxDensity:1,curve:1}
const S={...defaultBrush,theme:'light',seenRelease:'',color:'#3756bd',previous:'#ffbf38',colorMode:'hsv',paletteHue:null,chips:[...chips],presets:presets.map(x=>x.slice()),finger:true,autoFinger:true,slot:2}
S.collapsed={shapes:false,swatches:false,pressureSummary:false}
function readPrefs(p){
 if(!p||typeof p!=='object'||Array.isArray(p))return
 const validColor=c=>typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c)
 const validNumber=(v,lo,hi)=>Number.isInteger(v)&&v>=lo&&v<=hi
 const validPair=(size,density)=>validNumber(size,1,512)&&validNumber(density,0,255)
 for(const k of ['aa','soft','smooth','pressure','pressureSize','pressureDensity','finger','autoFinger']){
  if(typeof p[k]==='boolean')S[k]=p[k]
 }
 for(const k of ['minSize','minDensity'])if(Number.isFinite(p[k])&&p[k]>=0&&p[k]<=1)S[k]=p[k]
 for(const k of ['Size','Density']){
  const max=p['max'+k]
  S['max'+k]=Number.isFinite(max)&&max>=S['min'+k]&&max<=1?max:1
 }
 for(const k of ['color','previous'])if(validColor(p[k]))S[k]=p[k]
 if([.5,1,1.8].includes(p.curve))S.curve=p.curve
 if(validNumber(p.correction,0,20))S.correction=p.correction
 if(p.theme==='dark'||p.theme==='light')S.theme=p.theme
 if(typeof p.seenRelease==='string')S.seenRelease=p.seenRelease
 for(const id of Object.keys(S.collapsed))S.collapsed[id]=p.collapsed?.[id]===true
 if(p.colorMode==='extended')S.colorMode=p.colorMode
 if(validNumber(p.paletteHue,0,359))S.paletteHue=p.paletteHue
 if(!S.pressureSize&&!S.pressureDensity){S.pressure=false;S.pressureSize=true}
 if(validNumber(p.size,1,512))S.size=p.size
 if(validNumber(p.density,0,255))S.density=p.density
 if(validNumber(p.slot,-1,6))S.slot=p.slot
 S.presets=S.presets.map((fallback,i)=>{
  const pair=p.presets?.[i]
  return Array.isArray(pair)&&validPair(pair[0],pair[1])?pair.slice(0,2):fallback
 })
 S.chips=S.chips.map((fallback,i)=>validColor(p.chips?.[i])?p.chips[i]:fallback)
 return p
}
let storedPrefs
try{
 storedPrefs=readPrefs(JSON.parse(localStorage.getItem(prefKey)))
}catch{storedPrefs=null}
let noStore=false,toastTimer,tool='pen',arming=false,W=1440,H=1440,layers=[],active=null,docName='星の海',ready=false,gesture=null,revision=0,isExample=false
const display=$('display'),composite=display.getContext('2d'),stage=$('stage')
const tools={pen:'ペン',graphite:'鉛筆',watercolor:'水彩',eraser:'消しゴム',blur:'ぼかし',smudge:'指',gradient:'グラデーション',bucket:'塗りつぶし',text:'テキスト',select:'範囲選択'}
const navigationTools={dropper:'スポイト',hand:'手のひら'}
function toast(msg){$('toast').textContent=msg;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),2400)}
function prefs(){
 try{
  const environment={...storedPrefs?.environment,...S.environment}
  localStorage.setItem(prefKey,JSON.stringify({...storedPrefs,...S,environment}));return true
 }catch{if(!noStore)toast('設定はこの画面を閉じるまで有効です');noStore=true;return false}
}
for(const button of document.querySelectorAll('aside .fold')){
 const id=button.getAttribute('aria-controls'),panel=$(id)
 function syncFold(){
  panel.hidden=S.collapsed[id]
  button.setAttribute('aria-expanded',String(!panel.hidden))
 }
 syncFold()
 button.onclick=()=>{
  S.collapsed[id]=!S.collapsed[id]
  syncFold()
  prefs()
 }
}
function meter(value){
 const pc=Math.round(value*100)+'%'
 if($('pVal').textContent===pc)return
 $('pVal').textContent=pc;$('meter').querySelector('b').style.width=pc
}
function settings(erase=false){
 if(erase&&S.environment.eraser==='dot')return {...S,eraser:true,size:1,aa:false,soft:false,smooth:false,correction:0,pressureSize:false,pressureDensity:false}
 return {...S,eraser:erase,pressureSize:S.pressure&&S.pressureSize,pressureDensity:S.pressure&&S.pressureDensity}
}
function newCanvas(w=W,h=H){
 let c=document.createElement('canvas');c.width=w;c.height=h;return c
}
function ctxOf(c){return c.getContext('2d',{willReadFrequently:true})}
function fillSlider(el){el.style.setProperty('--pct',100*(el.value-el.min)/(el.max-el.min)+'%')}
function setActive(el,v){el.classList.toggle('active',!!v);el.setAttribute('aria-pressed',String(!!v))}
function setTool(name){
 if(gesture)return
 if(tool!==name)window.cancelPath?.()
 tool=name
 $('toolName').textContent=name==='eraser'?eraserLabel():tools[name]||navigationTools[name]
 for(const k in {...tools,...navigationTools})setActive($('tool-'+k),k===name)
 stage.style.cursor=({hand:'grab',dropper:'copy'})[tool]||'crosshair'
 $('cursor').style.display='none'
 window.updateToolPanel?.()
 drawTip()
}
for(const k in {...tools,...navigationTools}){
 const el=document.createElement('button');el.title=tools[k]||navigationTools[k];el.setAttribute('aria-label',el.title);el.id='tool-'+k
 el.innerHTML=icon(k);el.onclick=()=>setTool(k);$(tools[k]?'tools':'navigationTools').append(el)
}
$('pick').onclick=()=>setTool('dropper')
let tipId
function drawTip(){
 if(tipId)return
 tipId=requestAnimationFrame(()=>{
  tipId=0
  const a=$('dot').firstElementChild,b=$('strokeSample'),ctx=ctxOf(a),s=window.brushFor?.(tool)||settings()
  ctx.clearRect(0,0,a.width,a.height)
  let dot=new InkStroke(ctx,{...s,eraser:false,size:Math.min(52,s.size)})
  dot.point(28,28,1);dot.finish()
  const w=b.width,h=b.height,preview=ctxOf(b);preview.clearRect(0,0,w,h)
  const ink=new FreehandStroke(preview,{...s,eraser:false,size:Math.min(70,Math.max(2,Math.round(s.size*2.3)))})
  for(let i=0;i<=95;i++){
   const t=i/95;ink.point(43+t*(w-86),58+24*Math.sin(t*Math.PI*2+.38),Math.pow(Math.sin(Math.PI*t),.68))
  }ink.flush();ink.finish()
 })
}
function updateControls(skip){
 const numeric={size:'sz',density:'ds'}
 for(const [k,r] of Object.entries(numeric)){
  if(k!==skip)$(k).value=S[k]
  if(skip!==r)$(r).value=k==='size'?Math.round(1+511*Math.sqrt((S[k]-1)/511)):S[k]
  $(r).setAttribute('aria-valuetext',String(S[k]));fillSlider($(r))
 }
 for(const k of ['aa','soft','smooth','pressure','finger'])$(k).checked=S[k]
 window.syncTipOptions?.()
 for(const k of ['pressureSize','pressureDensity'])$(k).checked=S.pressure&&S[k]
 $('correction').value=S.correction
 $('targets').textContent=!S.pressure?'設定':S.pressureSize?(S.pressureDensity?'両方':'サイズ'):'濃度'
 const range=(on,low,high)=>S.pressure&&on?Math.round(low*100)+'〜'+Math.round(high*100)+'%':'オフ'
 $('sizeRange').textContent=range(S.pressureSize,S.minSize,S.maxSize)
 $('densityRange').textContent=range(S.pressureDensity,S.minDensity,S.maxDensity)
 const matches=([sz,d])=>S.size===sz&&S.density===d
 if(!S.presets[S.slot]||!matches(S.presets[S.slot]))S.slot=S.presets.findIndex(matches)
 Array.from($('presets').children).forEach((btn,i)=>{
  const [sz,d]=S.presets[i]
  btn.innerHTML='<span>'+sz+'</span><small>'+d+'</small>'
  btn.title='枠 '+(i+1)+'　'+sz+' px ／ 濃度 '+d
  btn.setAttribute('aria-label',btn.title)
  setActive(btn,i===S.slot&&!arming)
 })
 $('presets').classList.toggle('arming',arming)
 $('presetTitle').textContent=arming?'登録先を選択':'ブラシ登録'
 $('register').innerHTML=arming?'取消':icon('plus')+'登録'
 drawTip()
}
function register(i){
 S.presets[i]=[S.size,S.density];S.slot=i;arming=false
 updateControls()
 toast((i+1)+' 番に '+S.size+' px・濃度 '+S.density+' を登録'+(prefs()?'しました':'（今回のみ）'))
}
S.presets.forEach((_,i)=>{
 let btn=document.createElement('button'),timer,held=false
 btn.onpointerdown=e=>{held=false;clearTimeout(timer);timer=setTimeout(()=>{held=true;register(i)},600)}
 for(const k of ['pointerup','pointerout','pointercancel'])btn.addEventListener(k,()=>clearTimeout(timer))
 btn.oncontextmenu=e=>e.preventDefault()
 btn.onclick=()=>{if(held){held=false;return}if(arming)return register(i)
  S.slot=i;[S.size,S.density]=S.presets[i];updateControls();prefs()}
 $('presets').append(btn)
})
$('register').onclick=()=>{arming=!arming;updateControls()}
$('resetbrush').onclick=()=>{arming=false;Object.assign(S,defaultBrush);updateControls();prefs();toast('ブラシの設定を初期値に戻しました')}
for(const [k,r] of [['size','sz'],['density','ds']]){
 const field=$(k),range=$(r)
 field.onfocus=()=>field.select()
 field.oninput=()=>{if(field.value!==''){S[k]=int(field.value,+field.min,+field.max,S[k]);updateControls(k)}}
 field.onblur=field.onchange=()=>{S[k]=int(field.value,+field.min,+field.max,S[k]);updateControls();prefs()}
 field.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();field.blur()}}
 range.oninput=()=>{S[k]=k==='size'?1+Math.round((+range.value-1)**2/511):+range.value;updateControls(r)}
 range.onchange=()=>{updateControls();prefs()}
}
function setPressureTargets(size,density){
 S.pressure=size||density
 S.pressureSize=size||!S.pressure
 S.pressureDensity=density
}
for(const k of ['pressureSize','pressureDensity'])$(k).onchange=()=>{
 setPressureTargets($('pressureSize').checked,$('pressureDensity').checked)
 updateControls();prefs()
}
for(let i=0;i<=20;i++)$('correction').add(new Option(String(i),String(i)))
$('correction').onchange=()=>{S.correction=+$('correction').value;updateControls();prefs()}
for(const k of ['aa','soft','smooth','pressure','finger'])$(k).onchange=()=>{
 S[k]=$(k).checked
 if(k==='finger'){S.autoFinger=false;toast(S.finger?'指とペンで描画':'指は移動、ペンは描画')}
 updateControls();prefs()
}
function penDetected(){
 if(S.autoFinger&&S.finger){
  S.finger=false;$('finger').checked=false;prefs()
  toast('ペンを検出しました。指でキャンバスを移動できます')
 }
}
// Colors are stored as sRGB hex strings. The hue persists even at zero saturation.
let hue=0,sat=0,val=1
const toHex=rgb=>'#'+Array.from(rgb).slice(0,3).map(a=>Math.round(a).toString(16).padStart(2,'0')).join('')
function setColor(c,retain=false,{skipHex=false,save=true,keepPalette=false}={}){
 if(!/^#[0-9a-f]{6}$/i.test(c))return
 c=c.toLowerCase()
 if(!retain&&S.color!==c)S.previous=S.color
 S.color=c
 if(!retain){
  const [r,g,b]=c.slice(1).match(/../g).map(x=>parseInt(x,16)/255),top=Math.max(r,g,b),d=top-Math.min(r,g,b)
  val=top;sat=top?d/top:0
  if(d){
   hue=60*(((top===r?(g-b)/d:top===g?(b-r)/d+2:(r-g)/d+4)+6)%6)
   if(!keepPalette)S.paletteHue=Math.round(hue)%360
  }
 }
 $('fg').style.backgroundColor=c;$('previous').style.backgroundColor=S.previous
 $('nativeColor').value=c
 if(!skipHex)$('hex').value=c.toUpperCase()
 $('sv').style.backgroundColor='hsl('+hue+' 100% 50%)'
 const cross=$('sv').firstElementChild
 cross.style.left=sat*100+'%';cross.style.top=(1-val)*100+'%'
 $('hue').firstElementChild.style.top=hue/3.6+'%'
 Array.from($('swatches').children).forEach((el,i)=>el.classList.toggle('chosen',S.chips[i]===c))
 if(S.colorMode==='extended')renderExtended()
 window.updateGradientStrip?.()
 drawTip();if(!retain&&save)prefs()
}
function useHSV(){
 S.paletteHue=Math.round(hue)%360
 const f=n=>{let k=(n+hue/60)%6;return 255*val*(1-sat*Math.max(0,Math.min(k,4-k,1)))}
 setColor(toHex([f(5),f(3),f(1)]),true)
}
for(const id of ['sv','hue']){
 const el=$(id)
 function track(e){
  const r=el.getBoundingClientRect(),x=clamp((e.clientX-r.left)/r.width,0,1),y=clamp((e.clientY-r.top)/r.height,0,1)
  if(id==='sv'){sat=x;val=1-y}else hue=y*360
  useHSV()
 }
 el.onpointerdown=e=>{el.setPointerCapture(e.pointerId);S.previous=S.color;track(e)}
 el.onpointermove=e=>{if(el.hasPointerCapture(e.pointerId))track(e)}
 el.onpointerup=prefs
}
$('hex').onchange=()=>{const c='#'+$('hex').value.trim().replace(/^#/,'');if(/^#[0-9a-f]{6}$/i.test(c))setColor(c);else $('hex').value=S.color.toUpperCase()}
$('hex').onkeydown=e=>{if(e.key==='Enter')$('hex').blur()}
$('nativeColor').oninput=e=>setColor(e.target.value)
$('black').onclick=()=>{setColor('#000000');S.previous='#ffffff';setColor('#000000')}
$('swap').onclick=$('previous').onclick=()=>setColor(S.previous)
function palette(){
 $('swatches').replaceChildren()
 S.chips.forEach(c=>{const b=document.createElement('button');b.title=c.toUpperCase();b.setAttribute('aria-label',c);b.style.backgroundColor=c;b.onclick=()=>setColor(c);$('swatches').append(b)})
}
$('savecolor').onclick=()=>{
 if(S.chips.includes(S.color))return toast('すでにパレットにある色です')
 S.chips=[S.color,...S.chips.slice(0,23)];palette();setColor(S.color);toast('パレットの先頭に追加しました')
}
// Hue selection rebuilds the chart without replacing the current paint or the 24 saved colors.
function shadeColor(h,col,row){
 // Lightness 95%..11%, saturation 100%..10%. Keep a tint in the end rows.
 const light=(95-6*row)/100,saturation=(10-col)/10
 const a=saturation*Math.min(light,1-light)
 const channel=n=>Math.floor(255*(light-a*Math.max(-1,Math.min((n+h/30)%12-3,9-(n+h/30)%12,1)))+1e-8)
 return toHex([channel(0),channel(8),channel(4)])
}
function colorGrid(id,cols,choose){
 const group=$(id)
 for(let i=0;i<cols*15;i++){
  const b=document.createElement('button')
  b.tabIndex=i===0?0:-1
  b.onclick=()=>choose(b,i)
  b.onfocus=()=>{group.querySelector('[tabindex="0"]').tabIndex=-1;b.tabIndex=0}
  b.onkeydown=e=>{
   const offset={ArrowUp:-cols,ArrowDown:cols,ArrowLeft:-1,ArrowRight:1}[e.key]
   if(!offset)return
   e.preventDefault();group.children[i+offset]?.focus()
  }
  group.append(b)
 }
}
let chartHue
function renderExtended(){
 const h=S.paletteHue??0
 if(chartHue!==h){
  chartHue=h
  Array.from($('shades').children).forEach((b,i)=>{
   const color=shadeColor(h,i%10,Math.floor(i/10))
   b.style.backgroundColor=b.value=color
   b.title=color.toUpperCase();b.setAttribute('aria-label',b.title)
  })
  for(const b of $('hueSteps').children)setActive(b,Number(b.value)===Math.round(h/12)*12%360)
 }
 const selected=Array.from($('shades').children).find(b=>b.value===S.color)
 const prev=$('shades').querySelector('.active')
 if(prev!==selected){if(prev)setActive(prev,false);if(selected)setActive(selected,true)}
}
colorGrid('shades',10,b=>setColor(b.value,false,{keepPalette:true}))
colorGrid('hueSteps',2,b=>{S.paletteHue=+b.value;renderExtended();prefs()})
Array.from($('hueSteps').children).forEach((b,i)=>{
 const h=(i%2*15+Math.floor(i/2))*12
 b.value=h;b.style.backgroundColor='hsl('+h+' 100% 50%)'
 b.title='色相 '+h+'°';b.setAttribute('aria-label',b.title)
})
function showColorMode(){
 $('colorMode').value=S.colorMode
 $('extendedPalette').hidden=S.colorMode!=='extended'
 $('hsvPanel').hidden=S.colorMode!=='hsv'
 if(S.colorMode==='extended')renderExtended()
}
$('colorMode').onchange=e=>{S.colorMode=e.target.value;showColorMode();prefs()}
palette();setColor(S.color,false,{save:false,keepPalette:S.paletteHue!==null});showColorMode();updateControls();setTool(tool)
// Layer order is bottom to top. Store only modified brush tiles in drawing history.
const past=[],future=[]
let region=null
let historyLimit=60
function makeLayer(name,locked=false){
 const c=newCanvas(),ctx=ctxOf(c)
 if(!ctx)throw Error('キャンバスを確保できません')
 return {name,locked,c,ctx,visible:true,mode:'source-over',opacity:100}
}
function snapshot(){
 return {active,items:layers.map(l=>({l,visible:l.visible,mode:l.mode,locked:l.locked,name:l.name,opacity:l.opacity}))}
}
function swapState(mem){
 const next=snapshot()
 layers=mem.items.map(({l,...settings})=>Object.assign(l,settings));active=mem.active
 return next
}
function record(op){
 future.length=0;past.push(op)
 trimHistory()
}
function trimHistory(){
 let used=0
 for(let i=past.length-1;i>=0;i--){
  // Keep the most recent large resize reversible after a few small strokes.
  const protect=past[i].resized&&used<=4*1024*1024
  used+=past[i].bytes||256
  if(((used>64*1024*1024&&!protect)||past.length-i>historyLimit)&&i<past.length-1){past.splice(0,i+1);break}
 }
}
function remember(bytes=0){record({state:snapshot(),bytes})}
function tileOp(ink,layer=active){
 const parts=[]
 for(const t of ink.tiles.values())if(t.changed)parts.push({x:t.x,y:t.y,pix:new ImageData(t.original,t.w)})
 return {layer,parts,bytes:parts.reduce((n,t)=>n+t.pix.data.length,0)}
}
function entire(l=active){return {layer:l,parts:[{x:0,y:0,pix:l.ctx.getImageData(0,0,W,H)}],bytes:W*H*4}}
function revertPixels(op,swap){
 const ctx=op.layer.ctx
 for(const t of op.parts){
  let old=t.pix
  if(swap)t.pix=ctx.getImageData(t.x,t.y,old.width,old.height)
  ctx.putImageData(old,t.x,t.y)
 }
}
function historyStep(redo){
 if(!ready||gesture)return
 globalThis.cancelPath?.()
 const from=redo?future:past,to=redo?past:future,op=from.pop()
 if(!op)return
 if('region' in op){
  const current=region
  region=op.region;op.region=current;to.push(op)
  showLayers();refreshGuides();return
 }
 if(op.resized){
  op.resized=swapDimensions(op.resized)
  op.bytes=op.resized.w*op.resized.h*op.resized.layers.length*4
  toast((redo?'やり直し':'取り消し')+'　'+W+' × '+H+' px')
 }
 else if(op.state)op.state=swapState(op.state)
 else{revertPixels(op,true);active=op.layer}
 to.push(op);if(redo)trimHistory()
 edited()
}
$('undo').onclick=()=>historyStep(false);$('redo').onclick=()=>historyStep(true)
let rendering=false,renderArea=null,thumbFrame=0
let penPatch,zoomContext=null
function flatten(ctx=composite,area=null,patch=null){
 const x=area?area.l:0,y=area?area.t:0,w=area?area.r-x:W,h=area?area.b-y:H
 ctx.clearRect(x,y,w,h)
 for(const l of layers)if(l.visible&&l.opacity){
  ctx.globalCompositeOperation=l.mode;ctx.globalAlpha=l.opacity/100
  if(patch&&l===active)ctx.drawImage(patch,0,0,w,h,x,y,w,h)
  else if(area)ctx.drawImage(l.c,x,y,w,h,x,y,w,h)
  else ctx.drawImage(l.c,0,0)
 }
 ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over'
 if(ctx===composite&&zoomContext)drawZoom(area)
}
function firstMarkPatch(ink,area){
 // 編集中の層を直接 drawImage すると、続く書き込みで層全体のコピーが発生し得る。
 // 1タイルに収まる初点は、ブラシが既に持っている合成済みの画素を使う。
 if(ink.tiles.size!==1)return null
 penPatch??=ctxOf(newCanvas(128,128))
 if(!penPatch||penPatch.isContextLost?.())return null
 const tile=ink.tiles.values().next().value
 const x=area.l-tile.x,y=area.t-tile.y
 penPatch.putImageData(tile.image,-x,-y,x,y,area.r-area.l,area.b-area.t)
 return penPatch.canvas
}
function render(area=null){
 if(rendering){
  // A full refresh (e.g. undo or resize) always takes precedence.
  if(!area)renderArea=null
  else if(renderArea)extendBounds(renderArea,area.l,area.t,area.r,area.b)
  return
 }
 rendering=true;renderArea=area
 requestAnimationFrame(()=>{rendering=false;flatten(composite,renderArea);renderArea=null;window.refreshPreview()})
}
function renderInk(ink){
 if(!ink.dirty)return
 const area=ink.dirty
 ink.dirty=null
 // 初点の合成は前の線の終点や全体更新の予約と分ける。筆圧0で画素が変わらなければ次の入力まで待つ。
 if(ink.firstPenMark){
  ink.firstPenMark=false
  flatten(composite,area,firstMarkPatch(ink,area))
  window.refreshPreview()
 }else render(area)
}
function drawThumbnail(thumb,l){
 const k=Math.min(76/W,76/H),ctx=thumb.getContext('2d')
 ctx.clearRect(0,0,76,76)
 ctx.drawImage(l.c,(76-W*k)/2,(76-H*k)/2,W*k,H*k)
}
function queueThumbnail(){
 if(thumbFrame)return
 thumbFrame=requestAnimationFrame(()=>{
  thumbFrame=0
  const thumb=$('layerList').querySelector('.layer.active canvas')
  if(thumb)drawThumbnail(thumb,active)
 })
}
function syncHistory(){
 $('undo').disabled=!past.length;$('redo').disabled=!future.length
}
function showLayers(){
 syncHistory()
 $('up').disabled=active===layers.at(-1);$('down').disabled=active===layers[0];$('remove').disabled=layers.length===1
 $('opacity').value=active.opacity;fillSlider($('opacity'));$('alpha').textContent=active.opacity+'%'
 $('blend').value=active.mode;$('lock').innerHTML=icon(active.locked?'lock':'unlock')
 setActive($('lock'),active.locked)
 $('clearLayer').disabled=active.locked
 $('clearLayer').title=region?'選択範囲をクリア':'レイヤーをクリア'
 $('clearLayer').setAttribute('aria-label',$('clearLayer').title)
 const list=$('layerList'),pos=list.scrollTop;list.replaceChildren()
 for(const l of [...layers].reverse()){
  const el=document.createElement('div');el.className='layer'+(l===active?' active':'')
  const eye=document.createElement('button')
  eye.title=l.visible?'非表示にする':'表示する';eye.setAttribute('aria-label',l.name+'を'+eye.title)
  eye.innerHTML=icon(l.visible?'preview':'hidden')
  eye.onclick=e=>{e.stopPropagation();if(!editable())return;remember();l.visible=!l.visible;edited()}
  const thumb=newCanvas(76,76)
  thumb.className='checkers'
  drawThumbnail(thumb,l)
  const info=document.createElement('div');info.innerHTML='<strong></strong><small></small>'
  info.firstChild.textContent=l.name
  info.lastChild.textContent=Array.from($('blend').options).find(o=>o.value===l.mode)?.text+'  '+l.opacity+'%'
  el.append(eye,thumb,info)
  if(l.locked)el.insertAdjacentHTML('beforeend',icon('lock'))
  el.tabIndex=0;el.setAttribute('aria-label',l.name)
  el.onclick=()=>selectLayer(l)
  el.onkeydown=e=>{if(e.key==='Enter')el.click()}
  list.append(el)
 }
 list.scrollTop=pos
 window.refreshReferences?.()
}
function selectLayer(layer){
 if(!editable()||active===layer)return
 active=layer
 showLayers()
 // 選択は作品に保存するが、描画の履歴や各層のPNGは変更しない。
 if(!isExample){revision++;queueSave()}
}
function editable(){
 if(!ready||gesture){return false}
 return true
}
function drawable(){
 if(active.locked||!active.visible||active.opacity===0){toast(active.locked?'編集ロックを解除してください':'表示中のレイヤーを選んでください');return false}
 if(S.density===0){toast('濃度が 0 です');return false}
 return true
}
function edited(ink=null){
 delete active.backup
 revision++;isExample=false
 if(ink){renderInk(ink);syncHistory();queueThumbnail()}
 else{render();showLayers()}
 queueSave()
}
function showSelected(){document.querySelector('.layer.active')?.scrollIntoView({block:'nearest'})}
function addLayer(copy=false,img=null,name=null){
 if(!editable())return
 if(layers.length>=Math.min(24,Math.floor(28e6/W/H)))return toast('このサイズで追加できるレイヤー数の上限です')
 let n=1
 while(layers.some(l=>l.name==='レイヤー '+n))n++
 const l=makeLayer(name||(copy?active.name+' のコピー':'レイヤー '+n))
 if(copy){
  l.ctx.drawImage(active.c,0,0);l.mode=active.mode;l.opacity=active.opacity
 }else if(img){
  const s=Math.min(W/img.width,H/img.height,1)
  l.ctx.drawImage(img,(W-img.width*s)/2,(H-img.height*s)/2,img.width*s,img.height*s)
 }
 remember(W*H*4)
 layers.splice(layers.indexOf(active)+1,0,l);active=l;edited();showSelected()
}
$('add').onclick=()=>addLayer();$('duplicate').onclick=()=>addLayer(true)
$('remove').onclick=()=>{
 if(!editable()||layers.length<=1)return
 if(active.locked)return toast('レイヤーの編集ロックを解除してください')
 remember(W*H*4);const i=layers.indexOf(active)
 layers.splice(i,1);active=layers[Math.min(i,layers.length-1)];edited()
}
$('clearLayer').onclick=()=>{
 if(!editable()||active.locked)return
 if(region)return clearInsideRegion()
 record(entire());active.ctx.clearRect(0,0,W,H);edited()
}
function moveLayer(dir){
 if(!editable())return
 const i=layers.indexOf(active)
 if(i+dir<0||i+dir>=layers.length)return
 remember();layers.splice(i,1);layers.splice(i+dir,0,active);edited();showSelected()
}
$('up').onclick=()=>moveLayer(1);$('down').onclick=()=>moveLayer(-1)
$('lock').onclick=()=>{if(editable()){remember();active.locked=!active.locked;edited()}}
$('blend').onchange=()=>{if(editable()){remember();active.mode=$('blend').value;edited()}}
let opacityStart
$('opacity').oninput=()=>{
 if(!editable())return
 if(!opacityStart)opacityStart=snapshot()
 active.opacity=+$('opacity').value;fillSlider($('opacity'));$('alpha').textContent=active.opacity+'%';render()
}
$('opacity').onchange=()=>{if(opacityStart){record({state:opacityStart});opacityStart=null;edited()}}
function bucket(x,y,erase=false,options={}){
 // A merged reference can guide the eraser, but only the active layer is edited.
 if(!S.density)return
 const px=Math.floor(x),py=Math.floor(y),ctx=active.ctx
 const image=ctx.getImageData(0,0,W,H),arr=new Uint32Array(image.data.buffer)
 const merged=options.merged??(erase&&!S.environment.eraseActive)
 if(merged)flatten()
 const source=merged?composite:options.reference
 const ref=source?new Uint32Array(source.getImageData(0,0,W,H).data.buffer):arr
 const match=ref[py*W+px],col=S.color.slice(1).match(/../g).map(x=>parseInt(x,16))
 const value=new Uint32Array(new Uint8ClampedArray([...col,S.density]).buffer)[0]
 if(!erase&&!source&&!options.tolerance&&match===value)return
 if(erase&&!source&&!options.tolerance&&!image.data[(py*W+px)*4+3])return
 const visited=new Uint8Array(W*H)
 const same=i=>{
  if(i<0||i>=ref.length||visited[i]||options.region&&!options.region[i]||options.mask&&!options.mask[i])return false
  if(ref[i]===match)return true
  if(!options.tolerance)return false
  for(let shift=0;shift<32;shift+=8)if(Math.abs((ref[i]>>>shift&255)-(match>>>shift&255))>options.tolerance)return false
  return true
 }
 let changed=false
 const stack=[py*W+px]
 while(stack.length){
  const n=stack.pop();if(!same(n))continue
  const left=n-n%W,right=left+W
  let i=n,up=false,down=false
  while(i>left&&same(i-1))i--
  for(;i<right&&same(i);i++){
   visited[i]=1
   if(erase){
    const alpha=i*4+3,before=image.data[alpha]
    image.data[alpha]=Math.floor(before*(255-S.density)/255)
    if(!image.data[alpha])arr[i]=0
    if(before)changed=true
   }else if(arr[i]!==value){arr[i]=value;changed=true}
   if(same(i-W)){if(!up)stack.push(i-W);up=true}else up=false
   if(same(i+W)){if(!down)stack.push(i+W);down=true}else down=false
  }
 }
 if(!changed)return
 record(entire())
 ctx.putImageData(image,0,0);edited()
}
