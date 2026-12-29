'use strict'
const V={z:1,x:0,y:0,a:0,flip:false,fit:true}
const touches=new Map()
let panStart=null,pinch=null,tap=null,spaceDown=false,penPointer=null
function locationOnStage(e,r=stage.getBoundingClientRect()){
 return {x:e.clientX-r.left-r.width/2,y:e.clientY-r.top-r.height/2}
}
function localPoint(p){
 const a=V.a,cs=Math.cos(a),sn=Math.sin(a),x=(p.x-V.x)/V.z,y=(p.y-V.y)/V.z
 return {x:W/2+(x*cs+y*sn)*(V.flip?-1:1),y:H/2+y*cs-x*sn}
}
function placeAt(doc,p){
 const x=(doc.x-W/2)*V.z*(V.flip?-1:1),y=(doc.y-H/2)*V.z
 V.x=p.x-x*Math.cos(V.a)+y*Math.sin(V.a)
 V.y=p.y-x*Math.sin(V.a)-y*Math.cos(V.a)
}
function fitLevel(){
 const pad=stage.clientWidth<600?30:54
 return Math.max(.01,Math.min((stage.clientWidth-pad)/W,(stage.clientHeight-pad)/H,8))
}
// 親要素のCSS拡大で画素が補間される端末でも、画面に収まる範囲を原寸の合成結果から直接描く。
function updateZoom(width,height){
 const canvas=$('zoomPixels')
 zoomContext=null
 if(V.z>1&&width&&height){
  sizeViewport(canvas,width,height)
  const ctx=canvas.getContext('2d')
  if(ctx&&!ctx.isContextLost?.()){
   ctx.resetTransform()
   transformViewport(ctx,canvas,width,height)
   ctx.imageSmoothingEnabled=false
   zoomContext=ctx
   drawZoom()
  }
 }
 canvas.hidden=!zoomContext
 display.style.visibility=zoomContext?'hidden':''
 display.style.imageRendering=V.z>1?'pixelated':'auto'
 if(!zoomContext&&canvas.width)canvas.width=0
}
function drawZoom(area=null){
 const ctx=zoomContext,m=ctx.getTransform()
 ctx.save()
 ctx.resetTransform()
 if(area){
  // 小数倍率・回転時に隣の半透明画素を消さないよう、更新範囲を画面の整数座標で切り抜く。
  const x=(area.l+area.r)/2,y=(area.t+area.b)/2,w=(area.r-area.l)/2,h=(area.b-area.t)/2
  const cx=m.a*x+m.c*y+m.e,cy=m.b*x+m.d*y+m.f
  const dx=Math.abs(m.a)*w+Math.abs(m.c)*h,dy=Math.abs(m.b)*w+Math.abs(m.d)*h
  const l=Math.floor(cx-dx),t=Math.floor(cy-dy)
  ctx.beginPath();ctx.rect(l,t,Math.ceil(cx+dx)-l,Math.ceil(cy+dy)-t);ctx.clip()
 }
 ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height)
 ctx.setTransform(m)
 ctx.drawImage(display,0,0)
 ctx.restore()
}
function updateView(){
 const z=V.z,width=stage.clientWidth,height=stage.clientHeight,guides=$('guides')
 guides.style.setProperty('--unit',1/z+'px')
 guides.style.width=W+'px';guides.style.height=H+'px'
 guides.style.transform=$('sheet').style.transform='translate('+(width/2+V.x)+'px,'+(height/2+V.y)+'px) rotate('+V.a+'rad) scale('+(V.flip?-z:z)+','+z+') translate('+(-W/2)+'px,'+(-H/2)+'px)'
 updateZoom(width,height)
 $('zoom').textContent=+(z*100).toFixed(z<.1?1:0)+'%'
 $('angle').textContent=((Math.round(V.a*180/Math.PI)%360)+360)%360+'°'
 setActive($('flip'),V.flip)
 renderGrid()
}
function fit(reset=true){
 if(reset)V.flip=false
 Object.assign(V,{fit:true,x:0,y:0,z:Math.max(.01,fitLevel()),a:0})
 updateView()
}
function zoomTo(z,p={x:0,y:0}){
 const anchor=localPoint(p)
 V.fit=false;V.z=clamp(z,Math.min(.04,fitLevel()),64)
 placeAt(anchor,p);updateView()
}
new ResizeObserver(()=>{if(V.fit)fit(false);else updateView()}).observe(stage)
$('zoomIn').onclick=()=>zoomTo(zoomStep(V.z,1));$('zoomOut').onclick=()=>zoomTo(zoomStep(V.z,-1))
$('fit').onclick=()=>fit()
$('flip').onclick=()=>{V.flip=!V.flip;V.x=-V.x;V.a=-V.a;updateView()}
$('rotate').onclick=()=>{V.a+=Math.PI/2;[V.x,V.y]=[-V.y,V.x];V.fit=false;updateView()}
function hidePanels(){
 for(const side of ['Left','Right']){$(side.toLowerCase()).classList.remove('open');setActive($('show'+side),false)}
}
for(const side of ['Left','Right'])$('show'+side).onclick=()=>{
 const panel=$(side.toLowerCase()),show=!panel.classList.contains('open')
 hidePanels();if(show){panel.classList.add('open');setActive($('show'+side),true)}
}
$('focus').onclick=()=>{
 const hidden=$('studio').classList.toggle('focus');hidePanels()
 setActive($('focus'),hidden);$('focus').title=hidden?'パネルを表示':'パネルを隠す';$('focus').setAttribute('aria-label',$('focus').title)
}
stage.addEventListener('wheel',e=>{e.preventDefault();if(!gesture)zoomTo(V.z*Math.exp(clamp(-e.deltaY/475,-1,1)),locationOnStage(e))},{passive:false})
stage.oncontextmenu=e=>e.preventDefault()
// Suppress the compatibility click on a dialog opened by this same Pencil or finger tap.
stage.addEventListener('touchend',e=>{if($('dialog').open&&e.cancelable)e.preventDefault()},{passive:false})
for(const t of ['gesturestart','gesturechange','gestureend'])stage.addEventListener(t,e=>e.preventDefault(),{passive:false})
function isInside(p){return p.x>=0&&p.x<W&&p.y>=0&&p.y<H}
function takeColor(p){
 if(!isInside(p))return
 flatten()
 const data=composite.getImageData(Math.floor(p.x),Math.floor(p.y),1,1).data
 if(!data[3])return transparentPick()
 setColor(toHex(data))
 if(tool==='dropper')setTool('pen')
}
function moveShape(g,b){
 if(pointShapes.includes(g.shape)&&!g.extra&&g.points.length===1&&Math.hypot(b.x-g.start.x,b.y-g.start.y)*V.z<4)return
 if(g.shape==='free'&&g.mode==='select'){
  const prev=g.points.at(-1)
  if(Math.hypot(prev.x-b.x,prev.y-b.y)*V.z>=1)g.points.push(b)
 }else if(g.extra){
  g.points[g.node]=b
  g.start=g.points[0]
 }else g.points[1]=b
}
function pressure(e,kind=e.pointerType){return kind==='pen'&&Number.isFinite(e.pressure)?clamp(e.pressure,0,1):1}
const touchPen=Symbol('stylus')
const freehandTools=['pen','graphite','watercolor','eraser','blur','smudge']
function canResumeInk(){
 return ready&&!spaceDown&&freehandTools.includes(tool)&&paint.modes[tool]==='free'&&
  !(tool==='eraser'&&S.environment.eraser==='fill')&&!document.querySelector('aside.open,dialog[open],#shield:not([hidden])')
}
// iPadではペンのポインター通知が欠けても、スタイラスのタッチ通知が届く場合がある。
// 先に始まった入力経路だけで1画を扱い、指のタッチからは線を補わない。
function bindStylus(surface,owner,enabled){
 const types={touchstart:'pointerdown',touchmove:'pointermove',touchend:'pointerup',touchcancel:'pointercancel'}
 let last=null
 function handle(e){
  const start=e.type==='touchstart',move=e.type==='touchmove'
  const t=Array.from(e.changedTouches).find(t=>t.touchType==='stylus'||
   (!start&&last&&!t.touchType&&t.identifier===last.id))
  if(move&&e.cancelable&&(t||surface===stage&&penPointer!==null))e.preventDefault()
  if(!t)return
  if(start){
   // touchend が欠けた場合も新しい接触まで線を引き延ばさない。
   if(owner()===touchPen&&last)surface.onpointerup({...last,type:'pointerup',buttons:0,pressure:0})
   if(owner()!==null||!enabled())return
  }else if(owner()!==touchPen||last?.id!==t.identifier)return
  const type=types[e.type]
  const point={type,pointerType:'pen',pointerId:touchPen,button:0,buttons:start||move?1:0,
   clientX:t.clientX,clientY:t.clientY,pressure:t.force}
  last=start||move?{...point,id:t.identifier}:null
  surface['on'+type]({...point,preventDefault(){if(e.cancelable)e.preventDefault()}})
 }
 for(const type of Object.keys(types)){
  surface.addEventListener(type,handle,{passive:false})
 }
}
// Keep the last contact pressure within this stroke. A release normally reports zero.
function sampleInk(ink,e,project,ending=false,samples=e.getCoalescedEvents?.()||[]){
 function add(v){
  const last=ink.contact
  const p=ending&&!v.pressure&&last?last.p:pressure(v,e.pointerType)
  if(last&&v.clientX===last.x&&v.clientY===last.y&&p===last.p)return
  const q=project(v)
  ink.contact={x:v.clientX,y:v.clientY,p}
  ink.point(q.x,q.y,p)
 }
 for(const sample of samples)add(sample)
 add(e)
}
function beginDraw(e,doc,mode){
 if(mode==='dropper'){takeColor(doc);return}
 if(mode!=='select'&&!drawable())return
 const s=brushFor(mode),shape=paint.modes[mode]
 if(e.pointerType!=='pen'||shape!=='free')s.pressureSize=s.pressureDensity=false
 s.region=region?.mask
 if(mode==='eraser'&&S.environment.eraser==='fill')mode='eraseFill'
 const freehand=shape==='free'&&freehandTools.includes(mode)
 if(freehand&&((s.pressureSize&&s.maxSize===0)||(s.pressureDensity&&s.maxDensity===0))){
  return toast('右下の「筆圧」で最大値を0%より大きくしてください')
 }
 const extra=!!pathDraft&&pathDraft.mode===mode&&pathDraft.shape===shape&&pathDraft.layer===active
 const points=extra?pathDraft.points.slice():[doc]
 let node=-1
 if(extra){
  let nearest=14/V.z
  points.forEach((p,i)=>{
   const d=Math.hypot(doc.x-p.x,doc.y-p.y)
   if(d<nearest){nearest=d;node=i}
  })
  if(node<0){
   node=shape==='bezier'?Math.min(3,points.length):points.length
   points[node]=doc
  }
 }
 const g=gesture={id:e.pointerId,kind:e.pointerType,start:points[0],layer:active,s,mode,shape,points,extra,node,width:W,height:H}
 if(freehand){
  g.ink=s.effect?new WetStroke(active.ctx,s):new FreehandStroke(active.ctx,s)
  g.ink.firstPenMark=e.pointerType==='pen'
  sampleInk(g.ink,e,()=>doc);renderInk(g.ink)
 }else if(extra)previewShape(g)
}
function finishDraw(cancel=false,e=null){
 if(!gesture)return
 const g=gesture;gesture=null
 if(g.frame)cancelAnimationFrame(g.frame)
 if(g.ink){
  if(!cancel&&e){
   const r=stage.getBoundingClientRect()
   sampleInk(g.ink,e,v=>localPoint(locationOnStage(v,r)),true)
  }
  return finishInk(g,cancel)
 }
 if(cancel||!e){if(pathDraft)keepPath(pathDraft);else cancelPath();return}
 if(pointShapes.includes(g.shape))return keepPath(g)
 cancelPath()
 if(g.mode==='select'&&g.shape==='free'&&g.points.length<3)return
 if(g.mode==='gradient'&&g.points.length<2)return toast('ドラッグして色の方向を指定してください')
 if(g.shape!=='free'&&g.points.length<2)return toast('ドラッグして形状を指定してください')
 commitTool(g)
}
function navPoints(points){
 const [a,b]=points.values()
 if(!a||!b)return null
 return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(1,Math.hypot(b.x-a.x,b.y-a.y)),a:Math.atan2(b.y-a.y,b.x-a.x)}
}
function beginPinch(points){
 const a=navPoints(points)
 return a&&{...a,z:V.z,angle:V.a,anchor:localPoint(a)}
}
function updatePinch(start,points,rotate){
 const b=navPoints(points)
 V.fit=false;V.z=clamp(start.z*b.d/start.d,Math.min(.04,fitLevel()),64)
 if(rotate){
  V.a=start.angle+b.a-start.a
  if(Math.abs(V.a)<.045)V.a=0
 }
 placeAt(start.anchor,b);updateView()
}
function pan(e,p){
 if(panStart&&panStart.id===e.pointerId){
  V.x=panStart.x+p.x;V.y=panStart.y+p.y;V.fit=false;updateView()
 }
}
function makePan(id,p){panStart={id,x:V.x-p.x,y:V.y-p.y}}
// ペンが接触中なら、手のひらでツールや小窓を操作しないようにする。
function rejectPalm(e){
 if(penPointer===null||(e.type!=='touchstart'&&e.pointerType!=='touch'))return
 if(e.type==='touchstart'&&Array.from(e.changedTouches).some(t=>t.touchType==='stylus'))return
 if(e.cancelable)e.preventDefault()
 e.stopPropagation()
}
for(const type of ['pointerdown','touchstart','click']){
 document.addEventListener(type,rejectPalm,{capture:true,passive:false})
}
stage.onpointerdown=e=>{
 if(!ready||e.button>2)return
 if(document.querySelector('aside.open')){hidePanels();return}
 if(penPointer!==null){
  if(e.pointerType!=='pen'||penPointer===touchPen||(penPointer!==e.pointerId&&stage.hasPointerCapture(penPointer)))return
  // A new contact can reuse the same pen ID after an interrupted release.
  if(gesture?.kind==='pen')finishDraw()
 }
 e.preventDefault()
 // A select in the tool panel must not keep keyboard shortcuts during a stroke.
 if(document.activeElement.matches('input,select,textarea'))stage.focus({preventScroll:true})
 const p=locationOnStage(e),doc=localPoint(p),isTouch=e.pointerType==='touch'
 if(e.pointerType==='pen'){
  penPointer=e.pointerId
  penDetected();meter(pressure(e))
  if(gesture&&gesture.kind==='touch')finishDraw(true)
  touches.clear();panStart=pinch=tap=null
 }
 if(e.pointerId!==touchPen)stage.setPointerCapture(e.pointerId)
 if(isTouch){
  if(!touches.size)tap={start:performance.now(),count:0,moved:false}
  touches.set(e.pointerId,{...p,sx:p.x,sy:p.y})
  tap.count=Math.max(tap.count,touches.size)
  if(touches.size>=2){
   if(gesture?.kind==='touch')finishDraw(true)
   panStart=null;pinch=beginPinch(touches);return
  }
 }
 if(gesture)return
 if(spaceDown||e.button===1||tool==='hand'||(isTouch&&!S.finger)){
  makePan(e.pointerId,p);return
 }
 if(!isInside(doc))return
 beginDraw(e,doc,e.altKey||e.button===2?'dropper':tool)
}
function updateCursor(e,p,r){
 const env=S.environment,eraser=tool==='eraser'?env.eraser:null
 const cursor=$('cursor'),diameter=(eraser==='dot'?1:S.size)*V.z
 if(!env.cursor||eraser==='fill'||e.pointerType==='touch'||!freehandTools.includes(tool)||diameter<env.cursorMin||!isInside(localPoint(p))){cursor.style.display='none';return}
 Object.assign(cursor.style,{display:'block',left:p.x+r.width/2+'px',top:p.y+r.height/2+'px',width:diameter+'px',height:diameter+'px'})
}
stage.onpointerleave=()=>{$('cursor').style.display='none'}
// 画面内の別のボタンから移動したペンや、キャンセル済みの接触では再開しない。
let observedPenId=null
document.addEventListener('pointerdown',e=>{if(e.pointerType==='pen')observedPenId=e.pointerId},true)
document.addEventListener('pointerup',e=>{if(e.pointerId===observedPenId)observedPenId=null},true)
function tipPressed(e){return e.buttons===1&&e.pressure>0}
function recoverPenMove(e,r){
 const samples=(e.getCoalescedEvents?.()||[]).filter(tipPressed)
 const first=samples[0]||e
 if(!isInside(localPoint(locationOnStage(first,r))))return
 stage.onpointerdown({pointerType:'pen',pointerId:e.pointerId,button:0,buttons:1,
  clientX:first.clientX,clientY:first.clientY,pressure:first.pressure,preventDefault:()=>e.preventDefault()})
 if(gesture?.ink&&gesture.id===e.pointerId){
  sampleInk(gesture.ink,e,v=>localPoint(locationOnStage(v,r)),false,samples)
  renderInk(gesture.ink)
 }
}
stage.onpointermove=e=>{
 if(!ready)return
 if(penPointer===touchPen&&e.pointerType==='pen'&&e.pointerId!==touchPen)return
 const r=stage.getBoundingClientRect(),p=locationOnStage(e,r)
 if(e.pointerType==='pen'&&e.buttons===0&&e.pressure===0){
  if(e.pointerId===observedPenId)observedPenId=null
  if(e.pointerId===penPointer&&gesture?.ink){
   // 離した通知が欠けても、浮かせたペンの座標は終点にしない。
   finishDraw();penPointer=null;meter(0)
  }
  updateCursor(e,p,r)
  return
 }
 if(e.pointerType==='pen'&&penPointer===null&&!gesture&&!panStart&&!touches.size&&
    e.pointerId!==observedPenId&&tipPressed(e)&&!e.altKey&&canResumeInk()){
  recoverPenMove(e,r)
  updateCursor(e,p,r)
  return
 }
 if(e.pointerType==='pen'&&e.buttons)meter(pressure(e))
 if(touches.has(e.pointerId)){
  const saved=touches.get(e.pointerId)
  saved.x=p.x;saved.y=p.y
  if(Math.hypot(p.x-saved.sx,p.y-saved.sy)>6)tap.moved=true
  if(touches.size>=2&&pinch){
   if(!tap.moved)return
   updatePinch(pinch,touches,true);return
  }
 }
 if(panStart?.id===e.pointerId)return pan(e,p)
 updateCursor(e,p,r)
 if(!gesture||gesture.id!==e.pointerId)return
 const g=gesture
 if(g.ink){
  sampleInk(g.ink,e,v=>localPoint(locationOnStage(v,r)))
  renderInk(g.ink)
 }else{
  if(g.shape==='free'&&['bucket','eraseFill','text'].includes(g.mode))return
  moveShape(g,localPoint(p))
  if(!g.frame)g.frame=requestAnimationFrame(()=>{g.frame=0;if(gesture===g)previewShape(g)})
 }
}
function pointerEnd(e,canceled=false){
 if(panStart?.id===e.pointerId)panStart=null
 if(gesture?.id===e.pointerId)finishDraw(canceled,e)
 if(e.pointerId===penPointer){penPointer=null;meter(0)}
 if(!touches.has(e.pointerId))return
 touches.delete(e.pointerId)
 if(canceled)tap.moved=true
 if(touches.size>1)pinch=beginPinch(touches)
 if(touches.size===1){
  pinch=null
  const [id,p]=touches.entries().next().value
  makePan(id,p)
 }
 if(!touches.size){
  if(tap&&!tap.moved&&performance.now()-tap.start<320){
   if(tap.count===2)historyStep(false);else if(tap.count===3)historyStep(true)
  }
  tap=null
 }
}
stage.onpointerup=e=>pointerEnd(e)
stage.onpointercancel=e=>{
 if(e.pointerType==='pen'&&e.pointerId!==touchPen)observedPenId=e.pointerId
 pointerEnd(e,true)
}
stage.onlostpointercapture=e=>{
 if(stage.hasPointerCapture(e.pointerId))return
 // A capture loss has no reliable tip position. Keep already received pen samples.
 if(gesture?.ink&&gesture.kind==='pen'&&gesture.id===e.pointerId)finishDraw()
 pointerEnd(e,true)
}
bindStylus(stage,()=>penPointer,canResumeInk)
function endInput(){
 spaceDown=false;touches.clear();pinch=panStart=tap=penPointer=observedPenId=null;meter(0);finishDraw()
}
window.addEventListener('blur',endInput)
window.addEventListener('keydown',e=>{
 if($('dialog').open||/INPUT|SELECT|TEXTAREA/.test(e.target.nodeName))return
 const key=e.key.toLowerCase(),cmd=e.metaKey||e.ctrlKey
 if((key===' '||key==='enter')&&e.target.closest?.('#mainMenus,#menu'))return
 if((key===' '||key==='enter')&&e.target.closest?.('.fold,#savecolor,#pressureRange'))return
 if(key===' '&&e.target.closest?.('#extendedPalette,#tools,#shapes,#toolOptions,#pathActions'))return
 if(cmd&&key==='d'){e.preventDefault();$('clearRegion').click();return}
 if(key==='enter'&&pathDraft&&!e.target.closest?.('#pathActions')){e.preventDefault();$('pathApply').click();return}
 if(cmd&&['z','y','s','o','n'].includes(key)){
  e.preventDefault()
  if(key==='z'||key==='y')historyStep(key==='y'||e.shiftKey)
  else if(key==='o')pickFile(false)
  else $(key==='s'?'save':'new').click()
  return
 }
 if(cmd||e.altKey)return
 const mapped={b:'pen',e:'eraser',g:'bucket',i:'dropper',h:'hand',l:'pen'}
 if(mapped[key]){
  setTool(mapped[key])
  if(key==='l'||key==='b')chooseShape(key==='l'?'line':'free')
 }
 if(key===' '){spaceDown=true;e.preventDefault()}
 if(key==='['||key===']'){S.size=clamp(S.size+(key==='['?-1:1),1,512);updateControls();prefs()}
 if(key==='x')$('swap').click()
 if(key==='0')fit()
 if(key==='+'||key==='=')$('zoomIn').click()
 if(key==='-')$('zoomOut').click()
 if(key==='escape'){hidePanels();hideMenu();finishDraw(true);cancelPath();arming=false;updateControls()}
})
window.addEventListener('keyup',e=>{if(e.key===' ')spaceDown=false})
