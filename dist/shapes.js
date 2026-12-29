'use strict'
const shapes={free:'フリーハンド',line:'直線',rect:'長方形',solidRect:'長方形（塗り）',circle:'楕円',solidCircle:'楕円（塗り）',poly:'連続直線',rays:'集中線',spline:'曲線',bezier:'ベジェ曲線'}
const pointShapes=['poly','rays','spline','bezier']
function shapePaths(kind,points){
 const a=points[0],b=points.at(-1)
 if(points.length<2)return [points]
 if(kind==='rect'||kind==='solidRect')return [[a,{x:a.x,y:b.y},b,{x:b.x,y:a.y},a]]
 if(kind==='circle'||kind==='solidCircle'){
  const rx=(b.x-a.x)/2,ry=(b.y-a.y)/2
  const n=clamp(Math.ceil(Math.PI*Math.sqrt(Math.max(Math.abs(rx),Math.abs(ry))/.18)),24,480)
  return [Array.from({length:n+1},(_,i)=>{
   const t=i*2*Math.PI/n
   return {x:a.x+rx+rx*Math.cos(t),y:a.y+ry+ry*Math.sin(t)}
  })]
 }
 if(kind==='rays')return points.slice(1).map(p=>[a,p])
 if(kind==='bezier'||kind==='spline'){
  const path=[a]
  function cubic(p,q,r,s){
   const distance=(u,v)=>Math.hypot(u.x-v.x,u.y-v.y)
   const n=clamp(Math.ceil(Math.sqrt((distance(p,q)+distance(q,r)+distance(r,s))*2)),8,256)
   for(let i=1;i<=n;i++){
    const t=i/n,u=1-t
    const value=k=>u*u*u*p[k]+3*u*u*t*q[k]+3*u*t*t*r[k]+t*t*t*s[k]
    path.push({x:value('x'),y:value('y')})
   }
  }
  if(kind==='bezier'){
   const [start,end,c1=start,c2=c1===start?end:c1]=points
   cubic(start,c1,c2,end)
  }else{
   const bend=(p,q,r)=>({x:p.x+(q.x-r.x)/6,y:p.y+(q.y-r.y)/6})
   for(let i=1;i<points.length;i++){
    const p=points[i-1],q=points[i]
    cubic(p,bend(p,q,points[i-2]||p),bend(q,p,points[i+1]||q),q)
   }
  }
  return [path]
 }
 return [points]
}
function pathData(paths){
 return paths.map(path=>'M'+path.map(p=>p.x.toFixed(3)+' '+p.y.toFixed(3)).join('L')).join('')
}
function solidShape(g){
 return g.shape==='solidRect'||g.shape==='solidCircle'||(g.mode==='select'&&g.shape==='free')
}
function shapeArea(g,paths){
 const fill=solidShape(g)
 const stroke=g.s.size
 const data=pathData(paths)+(fill?'Z':'')
 return {fill,stroke,data}
}
// Rasterize once at document resolution. Selection and preview never enter the composite.
function rasterMask(g,paths){
 const c=newCanvas(),ctx=ctxOf(c)
 if(!ctx)throw Error('メモリ不足')
 const whole=g.shape==='free'&&g.mode==='gradient'
 const area=shapeArea(g,paths)
 const outline=new Path2D(area.data)
 ctx.lineCap='round';ctx.lineJoin='round';ctx.lineWidth=area.stroke
 if(g.mode==='text')paintText(ctx,g,paths,outline,area.fill)
 else if(whole)ctx.fillRect(0,0,W,H)
 else if(area.fill)ctx.fill(outline)
 else ctx.stroke(outline)
 if(g.mode==='gradient'){
  ctx.globalCompositeOperation='source-in'
  ctx.fillStyle=makeGradient(ctx,g);ctx.fillRect(0,0,W,H)
 }
 if(ctx.isContextLost?.())throw Error('メモリ不足')
 const pixels=ctx.getImageData(0,0,W,H).data
 c.width=c.height=1
 const mask=new Uint8Array(W*H)
 let x0=W,y0=H,x1=0,y1=0,first=-1
 for(let i=0;i<mask.length;i++){
  const alpha=pixels[i*4+3]
  if(!alpha)continue
  mask[i]=g.s.aa&&g.mode!=='select'&&g.mode!=='bucket'?alpha:alpha>=128?255:0
  if(!mask[i])continue
  const x=i%W,y=Math.floor(i/W)
  if(first<0)first=i
  x0=Math.min(x0,x);x1=Math.max(x1,x+1);y0=Math.min(y0,y);y1=Math.max(y1,y+1)
 }
 return {mask,x0,x1,y0,y1,area,first,colors:g.mode==='gradient'?pixels:null}
}
function setRegion(next){
 if(!region&&!next)return
 record({region,bytes:W*H})
 region=next;refreshGuides();showLayers()
}
function clearInsideRegion(){
 const before=entire(),image=active.ctx.getImageData(0,0,W,H)
 const words=new Uint32Array(image.data.buffer)
 for(let i=0;i<words.length;i++)if(region.mask[i])words[i]=0
 active.ctx.putImageData(image,0,0);record(before);edited()
}
function drawArea(g,area){
 const {x0,y0,x1,y1,mask,colors}=area,s=g.s
 if(s.effect){
  const b=g.points.at(-1)
  g.ink=new WetStroke(g.layer.ctx,s)
  g.ink.dab(x0,y0,x1,y1,s.size/2,b.x-g.start.x,b.y-g.start.y,s.density/255,(x,y)=>mask[y*W+x]/255)
  return
 }
 const ink=g.ink=new InkStroke(g.layer.ctx,s)
 for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
  const i=y*W+x
  if(!mask[i]||s.region&&!s.region[i])continue
  if(colors){ink.r=colors[i*4];ink.g=colors[i*4+1];ink.b=colors[i*4+2]}
  ink._ink(ink._tile(x>>7,y>>7),x,y,Math.round(mask[i]*s.density/255))
 }
 ink.publish()
}
function finishInk(g,cancel){
 if(!g.ink)return
 if(!cancel)g.ink.flush?.()
 const ink=g.ink,op=tileOp(ink,g.layer);ink.finish();g.ink=null
 if(cancel){revertPixels(op,false);render();queueThumbnail();return}
 if(op.parts.length){record(op);edited(ink)}
}
function commitGeometry(g){
 if(!ready||g.layer!==active||g.width!==W||g.height!==H)return
 try{
  const paths=shapePaths(g.shape,g.points)
  const bucketMode=g.mode==='bucket'||g.mode==='eraseFill'
  const single=bucketMode&&g.shape==='free'
  const area=single?null:rasterMask(g,paths)
  if(area?.first===-1){toast('範囲を広げてください');return}
  if(g.mode==='select'){
   setRegion({mask:area.mask,...area.area});return
  }
  if(bucketMode){
   const erase=g.mode==='eraseFill'||g.s.erase
   const ref=g.mode==='eraseFill'?!S.environment.eraseActive:g.s.reference
   let x=Math.floor(g.start.x),y=Math.floor(g.start.y)
   if(area&&(!area.mask[y*W+x]||region&&!region.mask[y*W+x])){
    const n=area.mask.findIndex((v,i)=>v&&(!region||region.mask[i]))
    if(n<0)return
    x=n%W;y=Math.floor(n/W)
   }
   bucket(x,y,erase,{merged:ref===true,reference:ref?.ctx,region:region?.mask,mask:area?.mask,
    tolerance:g.mode==='bucket'&&g.s.boundary?g.s.tolerance:0})
   return
  }
  drawArea(g,area);finishInk(g,false)
 }catch{
  finishInk(g,true)
  toast('描画できませんでした。範囲やサイズを小さくしてください')
 }
}
function commitTool(g){
 if(g.mode!=='select'&&(!drawable()||active!==g.layer))return
 if(g.mode==='text')textDialog(g)
 else if(solidShape(g)||['select','gradient','bucket','eraseFill'].includes(g.mode))commitGeometry(g)
 else{
  try{
   const ink=g.ink=g.s.effect?new WetStroke(g.layer.ctx,g.s):new InkStroke(g.layer.ctx,g.s)
   for(const path of shapePaths(g.shape,g.points)){
    ink.prev=null
    for(const p of path)ink.point(p.x,p.y)
   }
   finishInk(g,false)
  }catch{finishInk(g,true);toast('描画できませんでした。サイズを小さくしてください')}
 }
}

let pathDraft=null
function refreshGuides(){
 const clip=$('paintClip')
 clip.setAttribute('d',region?.data||'')
 clip.style.stroke=region?.fill?'none':'white';clip.style.fill=region?.fill?'white':'none'
 clip.style.strokeWidth=region?.stroke||0
 const band=$('regionBand')
 band.setAttribute('d',region&&!region.fill?region.data:'')
 band.style.strokeWidth=region?.stroke||0
 for(const id of ['regionBase','regionEdge']){
  const el=$(id)
  el.setAttribute('d',region?.data||'')
  el.style.fill=region?.fill&&id==='regionBase'?'#6161e214':'none'
 }
 $('clearRegion').hidden=!region||!!pathDraft
}
function previewShape(g){
 const paths=shapePaths(g.shape,g.points),area=shapeArea(g,paths)
 const guide=g.shape==='free'&&g.mode==='gradient'
 const preview=$('shapeBody')
 preview.removeAttribute('mask');preview.style.opacity=''
 preview.setAttribute('d',area.data)
 const color=g.mode==='select'?'#5853bf':g.s.eraser?'#ffffff':g.s.color
 preview.style.fill=area.fill?color:'none'
 preview.style.stroke=area.fill?'none':color
 preview.style.strokeWidth=guide?1/V.z:area.stroke
 if(g.mode==='gradient')previewGradient(g,area)
 for(const id of ['pathBase','pathEdge'])$(id).setAttribute('d',area.data)
 if(pointShapes.includes(g.shape)){
  const nodes=$('nodes'),bezier=g.shape==='bezier'
  const [a,b,c,d]=g.points
  $('handles').setAttribute('d',bezier&&c?pathData([[a,c],[b,d||c]]):'')
  while(nodes.childElementCount>g.points.length)nodes.lastChild.remove()
  for(const [i,p] of g.points.entries()){
   if(!nodes.children[i])nodes.append(document.createElementNS('http://www.w3.org/2000/svg','circle'))
   const dot=nodes.children[i]
   dot.setAttribute('cx',p.x);dot.setAttribute('cy',p.y);dot.classList.toggle('control',bezier&&i>=2)
  }
 }
}
function cancelPath(){
 pathDraft=null
 for(const id of ['pathBase','pathEdge','shapeBody','handles'])$(id).removeAttribute('d')
 $('nodes').replaceChildren()
 $('pathActions').hidden=true
 refreshGuides()
}
function keepPath(g){
 pathDraft=g;previewShape(g)
 $('pathActions').hidden=false;$('clearRegion').hidden=true
 $('pathApply').disabled=g.points.length<2
 $('pathHelp').textContent=g.points.length===1?'次の点を指定':g.shape==='bezier'?(g.points.length===4?'ドラッグで点を移動':'制御点を指定'):'タップで点を追加'
}
$('pathCancel').onclick=cancelPath
$('pathBack').onclick=()=>{
 if(!pathDraft)return
 pathDraft.points.pop()
 if(!pathDraft.points.length)cancelPath()
 else keepPath(pathDraft)
}
$('pathApply').onclick=()=>{
 if(!pathDraft||gesture)return
 const g=pathDraft;cancelPath();commitTool(g)
}
$('clearRegion').onclick=()=>{if(editable()){cancelPath();setRegion(null)}}
