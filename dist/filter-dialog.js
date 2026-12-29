'use strict'
// 数値欄とスライダーは同じ範囲、初期値、刻み幅を使う。
const filterSpecs={
 brightness:['明度・コントラスト調整',['brightness','明度',-100,100,0],['contrast','コントラスト',-100,100,0]],
 gamma:['ガンマ補正',['gamma','ガンマ',.1,5,1,.01]],
 levels:['レベル補正',['black','入力・黒',0,254,0],['white','入力・白',1,255,255],
  ['gamma','中間調',.1,5,1,.01],['low','出力・黒',0,254,0],['high','出力・白',1,255,255]],
 rgb:['RGB調整',['red','赤',-255,255,0],['green','緑',-255,255,0],['blue','青',-255,255,0]],
 hsv:['HSVカラー調整',['hue','色相（°）',-180,180,0],['saturation','彩度',-100,100,0],['value','明度',-100,100,0]],
 negative:['ネガポジ反転'],gray:['グレイスケール'],sepia:['セピアカラー'],tint:['描画色・背景色に着色'],
 binary:['2値化',['threshold','しきい値',0,255,128]],
 reduce:['減色（全体）',['colors','色数',2,256,16]],
 poster:['ポスタリゼーション',['steps','階調数',2,256,4]],
 outline:['縁取り',['width','太さ（px）',1,100,1]]
}
function colorMenuItems(){
 const items=[]
 for(const key of Object.keys(filterSpecs)){
  if(key==='outline')continue
  if(key==='negative'||key==='binary')items.push(null)
  items.push([null,filterSpecs[key][0],()=>filterDialog(key)])
 }
 return items
}
function filterControls(kind,fields){
 let html=fields.map(([id,label,min,max,value,step=1])=>{
  const attrs=' min="'+min+'" max="'+max+'" step="'+step+'" value="'+value+'"'
  return '<div class="filterParam"><label for="fx-'+id+'">'+label+'</label>'+
   '<input id="fxRange-'+id+'" type="range" aria-label="'+label+'のスライダー"'+attrs+'>'+
   '<input id="fx-'+id+'" type="number" inputmode="'+(min<0?'text':step<1?'decimal':'numeric')+'" required'+attrs+'></div>'
 }).join('')
 if(kind==='outline')html+=
  '<div class="filterField"><label for="fx-ink">色</label><select id="fx-ink">'+
  '<option value="fg">描画色</option><option value="bg">背景色</option><option value="black">黒</option><option value="white">白</option><option value="custom">指定色</option></select>'+
  '<input id="fx-color" type="color" aria-label="縁の色を指定"></div>'+
  '<div class="filterField"><label for="fx-reference">判定レイヤー</label><select id="fx-reference"></select></div>'+
  '<label class="filterCheck"><input id="fx-cut" type="checkbox">元画像を切り抜く</label>'+
  '<p>判定レイヤーの絵の外側に縁を描きます。切り抜くと、適用先で絵と重なる部分が透明になります。</p>'
 if(kind==='tint')html+=
  '<div class="filterField"><label for="fx-foreground">描画色</label><input type="color" id="fx-foreground"></div>'+
  '<div class="filterField"><label for="fx-background">背景色</label><input type="color" id="fx-background"></div>'+
  '<p>暗い部分を描画色に、明るい部分を背景色に近づけます。背景色の初期値は直前の色です。</p>'
 const notes={negative:'赤・緑・青の明暗を反転します。',gray:'明るさに応じて白から黒までの濃淡で表します。',
  sepia:'茶色を基調にした色合いに変えます。',reduce:'画像の色の分布をもとに、指定した色数以内にまとめます。',
  poster:'赤・緑・青をそれぞれ指定した階調数に分けます。'}
 if(notes[kind])html+='<p>'+notes[kind]+'</p>'
 return html
}
// モーダルの背後には入力を渡さず、キャンバス上の2本指だけを表示操作に使う。
function bindFilterGestures(move){
 const controller=new AbortController(),{signal}=controller
 const fingers=new Map()
 let drag=null,zoom=null
 function position(x,y){
  const bounds=$('studio').getBoundingClientRect(),top=$('top').getBoundingClientRect().top
  const box=dialog.getBoundingClientRect()
  dialog.style.setProperty('--fx-x',clamp(x,bounds.left+6,bounds.right-box.width-6)+'px')
  dialog.style.setProperty('--fx-y',clamp(y,top+6,bounds.bottom-box.height-6)+'px')
  dialog.classList.add('filterFloating')
 }
 function dock(){
  dialog.classList.remove('filterFloating','dragging')
  dialog.style.removeProperty('--fx-x');dialog.style.removeProperty('--fx-y')
  drag=null
 }
 move.onclick=()=>{
  const box=dialog.getBoundingClientRect()
  const vertical=getComputedStyle(dialog).getPropertyValue('--fx-vertical').trim()==='1'
  const opposite=vertical?box.top+box.bottom>=innerHeight:box.left+box.right>=innerWidth
  dock()
  dialog.classList.toggle('filterOpposite',opposite)
 }
 function constrain(){
  if(!dialog.open||!dialog.classList.contains('filterFloating'))return
  const box=dialog.getBoundingClientRect()
  position(box.left,box.top)
 }
 const observer=new ResizeObserver(constrain)
 observer.observe(dialog)
 window.addEventListener('resize',constrain,{signal})
 dialog.addEventListener('pointerdown',e=>{
  if(e.button!==0)return
  if(e.target.closest('.heading')&&!e.target.closest('button')&&!drag&&!fingers.size){
   e.preventDefault()
   const box=dialog.getBoundingClientRect()
   dialog.setPointerCapture(e.pointerId)
   drag={id:e.pointerId,x:e.clientX-box.left,y:e.clientY-box.top}
   dialog.classList.add('dragging')
   return
  }
  if(e.pointerType!=='touch'||!onBackdrop(e))return
  // 通常の外側タップによる取消は残し、複数の指や移動後のクリックは除外する。
  if(drag||fingers.size)backdropDown=false
  if(drag||fingers.size>=2)return
  const r=stage.getBoundingClientRect(),p=locationOnStage(e,r)
  if(Math.abs(p.x)>r.width/2||Math.abs(p.y)>r.height/2)return
  dialog.setPointerCapture(e.pointerId)
  fingers.set(e.pointerId,{...p,sx:p.x,sy:p.y})
  if(fingers.size===2)zoom=beginPinch(fingers)
 },{signal})
 dialog.addEventListener('pointermove',e=>{
  if(drag?.id===e.pointerId){
   position(e.clientX-drag.x,e.clientY-drag.y)
   return
  }
  const finger=fingers.get(e.pointerId)
  if(!finger)return
  const p=locationOnStage(e)
  if(Math.hypot(p.x-finger.sx,p.y-finger.sy)>6)backdropDown=false
  Object.assign(finger,p)
  if(zoom)updatePinch(zoom,fingers,false)
 },{signal})
 function release(e){
  if(drag?.id===e.pointerId){
   drag=null;dialog.classList.remove('dragging')
  }
  if(fingers.delete(e.pointerId))zoom=null
 }
 for(const type of ['pointerup','pointercancel','lostpointercapture'])dialog.addEventListener(type,release,{signal})
 function preventPageZoom(e){
  if(e.target!==dialog||!e.cancelable)return
  if(e.type!=='touchstart'||e.touches.length>1)e.preventDefault()
 }
 for(const type of ['gesturestart','gesturechange','gestureend','touchstart','touchmove']){
  dialog.addEventListener(type,preventPageZoom,{signal,passive:false})
 }
 window.addEventListener('blur',()=>{
  drag=zoom=null;fingers.clear();dialog.classList.remove('dragging');backdropDown=false
 },{signal})
 return ()=>{controller.abort();observer.disconnect();dock()}
}
function filterDialog(kind){
 if(!editable())return
 if(active.locked||!active.visible||!active.opacity){
  toast(active.locked?'編集ロックを解除してください':'表示中のレイヤーを選んでください')
  return
 }
 if(pathDraft)return toast('描きかけの図形を確定するか、取り消してください')
 const [title,...fields]=filterSpecs[kind],target=active,mask=region?.mask
 const outline=kind==='outline',tint=kind==='tint'
 let before,source,result
 try{
  before=entire(target);source=before.parts[0].pix
  result=new ImageData(W,H)
 }catch{return toast('画像を読み取れません。ほかのウインドウを閉じて再度お試しください')}
 modal(title,'<div id="filterBody"><div id="filterPreview" class="checkers">'+
  '<canvas id="fx-image" aria-label="適用先レイヤーのプレビュー"></canvas></div>'+
  '<div><div id="fx-scope"></div><label class="filterCheck"><input id="fx-preview" type="checkbox" checked>プレビュー</label></div></div>'+
  '<div id="filterFields">'+filterControls(kind,fields)+
  '<p id="fx-error" role="alert" hidden></p></div>','OK',apply)
 dialog.classList.add('filterDialog')
 const move=document.createElement('button')
 move.type='button';move.id='fx-move';move.className='small'
 move.innerHTML=icon('swap')+'<span>位置切替</span>'
 move.setAttribute('aria-label','位置切替（設定画面を反対側に移動）')
 $('cancel').before(move)
 const unbindGestures=bindFilterGestures(move)
 $('fx-scope').textContent='適用先　'+target.name+(mask?'（選択範囲内）':'')
 if(fields.length||tint)$('actions').insertAdjacentHTML('afterbegin','<button type="button" id="fx-reset">リセット</button>')
 const canvas=$('fx-image'),preview=$('fx-preview'),message=$('fx-error')
 canvas.width=W;canvas.height=H
 if(W<=canvas.clientWidth&&H<=canvas.clientHeight)canvas.style.imageRendering='pixelated'
 const ctx=canvas.getContext('2d')
 const colors={fg:S.color,bg:S.previous,black:'#000000',white:'#ffffff'}
 const field=id=>$('fx-'+id)
 const swatches=content.querySelectorAll('input[type=color]')
 for(const swatch of swatches)if(swatch.type==='text'){
  swatch.classList.add('colorCode');swatch.maxLength=7
  swatch.pattern='#[0-9a-fA-F]{6}';swatch.required=true
 }
 let frame=0,dirty=true,fieldMap=null,reference=null,showing=false
 let hasColor=false
 if(!outline){
  for(let i=3;i<source.data.length;i+=4){
   if(source.data[i]&&(!mask||mask[i>>2])){hasColor=true;break}
  }
 }
 function reset(){
  for(const [id,,,,value] of fields){
   const range=$('fxRange-'+id)
   range.value=field(id).value=value;fillSlider(range)
  }
  if(outline){
   field('reference').value=String(layers.indexOf(target))
   field('cut').checked=false;field('ink').value='fg';field('color').value=colors.fg
  }
  if(tint){field('foreground').value=colors.fg;field('background').value=colors.bg}
  refresh()
 }
 function error(text){
  message.textContent=text;message.hidden=!text
  $('yes').disabled=!!text
  return false
 }
 function compute(render=true){
  if(!dirty)return true
  if(!outline&&!hasColor)return error(mask?'選択範囲に絵がありません。範囲を選び直してください。':'絵のあるレイヤーを選んでください。')
  const options={}
  for(const swatch of swatches)if(!swatch.validity.valid)return error('色は # に続けて6桁の16進数で入力してください。')
  for(const [id] of fields){
   const input=field(id)
   if(!input.validity.valid)return error('入力できる範囲は '+input.min+' 〜 '+input.max+'、刻み幅は '+input.step+' です。')
   options[id]=input.valueAsNumber
  }
  if(kind==='levels'&&(options.black>=options.white||options.low>=options.high)){
   return error('入力と出力の両方で、黒の値を白より小さくしてください。')
  }
  if(outline){
   const layer=layers[+field('reference').value]
   if(reference!==layer){
    const image=layer===target?source:layer.ctx.getImageData(0,0,W,H)
    fieldMap=PixelFilters.distances(image.data,W,H);reference=layer
   }
   if(!fieldMap.filled)return error('判定レイヤーに絵がありません。絵のあるレイヤーを選んでください。')
   if(fieldMap.filled===W*H)return error('縁を描く余白がありません。透明部分のあるレイヤーを選んでください。')
   options.color=field('color').value;options.cut=field('cut').checked
   if(render)PixelFilters.outline(options,source.data,result.data,mask,fieldMap)
  }else if(render){
   if(tint){options.foreground=field('foreground').value;options.background=field('background').value}
   PixelFilters.color(kind,options,source.data,result.data,mask)
  }
  error('');dirty=!render;return true
 }
 // 小窓の描画バッファは原寸。表示の合成時だけ選択レイヤーと差し替え、保存元の画素には触れない。
 function restoreCanvas(){
  if(!showing)return
  showing=false
  flatten();window.refreshPreview()
 }
 function queuePreview(){
  if(frame)return
  frame=requestAnimationFrame(()=>{
   frame=0
   if(!dialog.open||!canvas.isConnected)return
   try{
    const show=compute(preview.checked)&&preview.checked
    if(!ctx||ctx.isContextLost?.())throw Error()
    ctx.putImageData(show?result:source,0,0)
    if(show){
     showing=true
     flatten(composite,null,canvas)
     window.refreshPreview()
    }else restoreCanvas()
   }catch{
    restoreCanvas()
    error('プレビューを表示できません。ほかのウインドウを閉じて再度お試しください。')
   }
  })
 }
 function refresh(){
  dirty=true
  queuePreview()
 }
 function apply(){
  if(!editable()||target!==active||target.locked||!target.visible||!target.opacity||source.width!==W||source.height!==H){
   return error('適用先が変わりました。キャンセルしてレイヤーを選び直してください。')
  }
  try{
   if(!compute())return false
   const previous=new Uint32Array(source.data.buffer),next=new Uint32Array(result.data.buffer)
   let i=0
   while(i<next.length&&previous[i]===next[i])i++
   if(i===next.length){toast('変更される画素はありません');return true}
   if(target.ctx.isContextLost?.())throw Error()
   target.ctx.putImageData(result,0,0)
  }catch{return error('適用できません。ほかのウインドウを閉じて再度お試しください。')}
  record(before);edited()
  showing=false
  return true
 }
 for(const [id] of fields){
  const range=$('fxRange-'+id),input=field(id)
  range.oninput=()=>{input.value=range.value;fillSlider(range);refresh()}
  input.oninput=()=>{if(input.validity.valid){range.value=input.value;fillSlider(range)}refresh()}
 }
 if(outline){
  const list=field('reference')
  for(let i=layers.length-1;i>=0;i--)list.add(new Option((layers.length-i)+'. '+layers[i].name+(layers[i]===target?'（適用先）':''),String(i)))
  list.onchange=field('cut').onchange=refresh
  field('ink').onchange=()=>{
   const color=colors[field('ink').value]
   if(color)field('color').value=color
   refresh()
  }
  field('color').oninput=()=>{field('ink').value='custom';refresh()}
 }
 if(tint)field('foreground').oninput=field('background').oninput=refresh
 if(field('reset'))field('reset').onclick=reset
 preview.onchange=queuePreview
 dialog.addEventListener('close',()=>{
  unbindGestures()
  cancelAnimationFrame(frame)
  restoreCanvas()
  canvas.width=0;move.remove()
  if(!canvas.isConnected)return
  dialog.classList.remove('filterDialog','filterOpposite')
  $('form').onsubmit=null
  content.replaceChildren();$('actions').replaceChildren()
 },{once:true})
 reset()
}
