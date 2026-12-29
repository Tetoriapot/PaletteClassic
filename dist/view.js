'use strict'
const V={z:1,x:0,y:0,a:0,flip:false,fit:true}
const touches=new Map()
let panStart=null,pinch=null,tap=null,spaceDown=false,penPointer=null
function locationOnStage(e){
 const r=stage.getBoundingClientRect()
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
function updateView(){
 const z=V.z
 $('sheet').style.transform='translate('+(stage.clientWidth/2+V.x)+'px,'+(stage.clientHeight/2+V.y)+'px) rotate('+V.a+'rad) scale('+(V.flip?-z:z)+','+z+') translate('+(-W/2)+'px,'+(-H/2)+'px)'
 display.style.imageRendering=z>=2?'pixelated':'auto'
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
function shape(g,b){
 if(g.ink){revertPixels(tileOp(g.ink,g.layer),false);g.ink.finish()}
 const a=g.start,ink=g.ink=new InkStroke(g.layer.ctx,g.s)
 if(g.mode==='circle'){
  let rx=(b.x-a.x)/2,ry=(b.y-a.y)/2,n=clamp(Math.ceil(Math.PI*Math.sqrt(Math.max(Math.abs(rx),Math.abs(ry))/.18)),24,480)
  for(let i=0;i<=n;i++){
   let t=i*2*Math.PI/n;ink.point(a.x+rx+rx*Math.cos(t),a.y+ry+ry*Math.sin(t))
  }
 }else{
  ink.point(a.x,a.y)
  if(g.mode==='rect')ink.point(a.x,b.y)
  ink.point(b.x,b.y)
  if(g.mode==='rect'){ink.point(b.x,a.y);ink.point(a.x,a.y)}
 }
 render()
}
function pressure(e){return e.pointerType==='pen'&&Number.isFinite(e.pressure)?clamp(e.pressure,0,1):1}
function beginDraw(e,doc,mode){
 if(mode==='dropper'){takeColor(doc);return}
 if(!drawable())return
 if(mode==='eraser'&&S.environment.eraser==='fill')mode='eraseFill'
 const g=gesture={id:e.pointerId,kind:e.pointerType,start:doc,layer:active,s:settings(mode==='eraser'),mode}
 if(['pen','eraser'].includes(mode)){
  g.ink=new FreehandStroke(active.ctx,g.s);g.ink.point(doc.x,doc.y,pressure(e));render()
 }else if(mode!=='bucket'&&mode!=='eraseFill')shape(g,doc)
}
function finishDraw(cancel=false,e=null){
 if(!gesture)return
 const g=gesture;gesture=null
 if(g.frame)cancelAnimationFrame(g.frame)
 if(g.mode==='bucket'||g.mode==='eraseFill'){
  if(!cancel)bucket(g.start.x,g.start.y,g.mode==='eraseFill')
  return
 }
 if(!cancel&&g.latest)shape(g,g.latest)
 if(!cancel&&g.ink instanceof FreehandStroke)g.ink.flush()
 const op=tileOp(g.ink,g.layer);g.ink.finish()
 if(cancel){revertPixels(op,false);render();return}
 if(op.parts.length){record(op);edited()}
}
function navPoints(){
 const [a,b]=Array.from(touches.values())
 if(!a||!b)return null
 return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(1,Math.hypot(b.x-a.x,b.y-a.y)),a:Math.atan2(b.y-a.y,b.x-a.x)}
}
function startNav(){
 const a=navPoints()
 if(!a){pinch=null;return}
 pinch={...a,z:V.z,angle:V.a,anchor:localPoint(a)}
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
 if(penPointer!==null&&penPointer!==e.pointerId)return
 e.preventDefault()
 const p=locationOnStage(e),doc=localPoint(p),isTouch=e.pointerType==='touch'
 if(e.pointerType==='pen'){
  penPointer=e.pointerId
  penDetected();meter(pressure(e))
  if(gesture&&gesture.kind==='touch')finishDraw(true)
  touches.clear();panStart=pinch=tap=null
 }
 stage.setPointerCapture(e.pointerId)
 if(isTouch){
  if(!touches.size)tap={start:performance.now(),count:0,moved:false}
  touches.set(e.pointerId,{...p,sx:p.x,sy:p.y})
  tap.count=Math.max(tap.count,touches.size)
  if(touches.size>=2){
   if(gesture?.kind==='touch')finishDraw(true)
   panStart=null;startNav();return
  }
 }
 if(gesture)return
 if(spaceDown||e.button===1||tool==='hand'||(isTouch&&!S.finger)){
  makePan(e.pointerId,p);return
 }
 if(!isInside(doc))return
 beginDraw(e,doc,e.altKey||e.button===2?'dropper':tool)
}
function updateCursor(e,p){
 const env=S.environment,eraser=tool==='eraser'?env.eraser:null
 const cursor=$('cursor'),diameter=(eraser==='dot'?1:S.size)*V.z
 if(!env.cursor||eraser==='fill'||e.pointerType==='touch'||!['pen','eraser'].includes(tool)||diameter<env.cursorMin||!isInside(localPoint(p))){cursor.style.display='none';return}
 Object.assign(cursor.style,{display:'block',left:p.x+stage.clientWidth/2+'px',top:p.y+stage.clientHeight/2+'px',width:diameter+'px',height:diameter+'px'})
}
stage.onpointerleave=()=>{$('cursor').style.display='none'}
stage.onpointermove=e=>{
 if(!ready)return
 const p=locationOnStage(e)
 if(e.pointerType==='pen'&&e.buttons)meter(pressure(e))
 if(touches.has(e.pointerId)){
  const saved=touches.get(e.pointerId)
  saved.x=p.x;saved.y=p.y
  if(Math.hypot(p.x-saved.sx,p.y-saved.sy)>6)tap.moved=true
  if(touches.size>=2&&pinch){
   if(!tap.moved)return
   const b=navPoints()
   V.fit=false;V.z=clamp(pinch.z*b.d/pinch.d,Math.min(.04,fitLevel()),64)
   V.a=pinch.angle+b.a-pinch.a
   if(Math.abs(V.a)<.045)V.a=0
   placeAt(pinch.anchor,b);updateView();return
  }
 }
 if(panStart?.id===e.pointerId)return pan(e,p)
 updateCursor(e,p)
 if(!gesture||gesture.id!==e.pointerId)return
 const g=gesture
 if(g.mode==='bucket'||g.mode==='eraseFill')return
 if(g.mode==='pen'||g.mode==='eraser'){
  const samples=e.getCoalescedEvents?.()||[]
  const r=stage.getBoundingClientRect()
  for(const v of samples.length?samples:[e]){
   let q=localPoint({x:v.clientX-r.left-r.width/2,y:v.clientY-r.top-r.height/2})
   g.ink.point(q.x,q.y,pressure(v))
  }render()
 }else{
  g.latest=localPoint(p)
  if(!g.frame)g.frame=requestAnimationFrame(()=>{g.frame=0;if(gesture===g)shape(g,g.latest)})
 }
}
function pointerEnd(e,canceled=false){
 if(e.pointerId===penPointer){penPointer=null;meter(0)}
 if(panStart?.id===e.pointerId)panStart=null
 if(gesture?.id===e.pointerId)finishDraw(canceled,e)
 if(!touches.has(e.pointerId))return
 touches.delete(e.pointerId)
 if(canceled)tap.moved=true
 if(touches.size>1)startNav()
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
stage.onpointerup=e=>pointerEnd(e);stage.onpointercancel=stage.onlostpointercapture=e=>pointerEnd(e,true)
function endInput(){
 spaceDown=false;touches.clear();pinch=panStart=tap=penPointer=null;meter(0);finishDraw()
}
window.addEventListener('blur',endInput)
window.addEventListener('keydown',e=>{
 if($('dialog').open||/INPUT|SELECT|TEXTAREA/.test(e.target.nodeName))return
 const key=e.key.toLowerCase(),cmd=e.metaKey||e.ctrlKey
 if(key===' '&&e.target.closest?.('#extendedPalette'))return
 if(cmd&&['z','y','s','o','n'].includes(key)){
  e.preventDefault()
  if(key==='z'||key==='y')historyStep(key==='y'||e.shiftKey)
  else if(key==='o')pickFile(false)
  else $(key==='s'?'save':'new').click()
  return
 }
 if(cmd||e.altKey)return
 const mapped={b:'pen',e:'eraser',g:'bucket',i:'dropper',h:'hand',l:'line'}
 if(mapped[key])setTool(mapped[key])
 if(key===' '){spaceDown=true;e.preventDefault()}
 if(key==='['||key===']'){S.size=clamp(S.size+(key==='['?-1:1),1,512);updateControls();prefs()}
 if(key==='x')$('swap').click()
 if(key==='0')fit()
 if(key==='+'||key==='=')$('zoomIn').click()
 if(key==='-')$('zoomOut').click()
 if(key==='escape'){hidePanels();hideMenu();finishDraw(true);arming=false;updateControls()}
})
window.addEventListener('keyup',e=>{if(e.key===' ')spaceDown=false})
