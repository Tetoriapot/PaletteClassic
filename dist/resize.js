'use strict'
// Keep both sets of layer objects intact. Earlier strokes and later strokes
// each refer to their own layer by identity, even after multiple resizes.
function swapDimensions(next){
 const previous={w:W,h:H,layers,active,view:{...V},region}
 region=next.region||null
 globalThis.cancelPath?.()
 W=next.w;H=next.h;layers=next.layers;active=next.active
 if(W<display.width)display.width=W
 if(H!==display.height)display.height=H
 if(W!==display.width)display.width=W
 $('dims').textContent=W+' × '+H+' px'
 if(next.view&&!next.view.fit){
  Object.assign(V,next.view);updateView()
 }else{
  V.flip=next.view?.flip??false
  fit(false)
 }
 $('cursor').style.display='none'
 return previous
}
function checkDimensions(w,h,count=layers.length){
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1)return '幅と高さに1以上の整数を入力してください。'
 if(w>4096||h>4096)return '幅と高さはそれぞれ4096 pxまでです。'
 if(!validDims(w,h))return '合計629万画素までです。幅か高さを小さくしてください。'
 if(w*h*count>28e6)return '今のレイヤー数では合計'+Math.floor(2800/count)+'万画素までです。'
 return ''
}
function placement(kind,w,h,anchor){
 if(kind==='scale')return [0,0,w,h]
 return [Math.floor((w-W)*(anchor%3)/2),Math.floor((h-H)*Math.floor(anchor/3)/2),W,H]
}
function paintResized(ctx,source,rect,w,h,white,smooth){
 const [x,y,dw,dh]=rect
 ctx.imageSmoothingEnabled=smooth
 if(smooth)ctx.imageSmoothingQuality='high'
 if(white){
  // Fill only the added margins. Keep holes in the existing drawing transparent.
  ctx.fillStyle='white'
  ctx.beginPath();ctx.rect(0,0,w,h);ctx.rect(x,y,dw,dh);ctx.fill('evenodd')
 }
 ctx.drawImage(source,x,y,dw,dh)
}
function changeDimensions(opts){
 const {kind,w,h,anchor,white,smooth}=opts
 const problem=checkDimensions(w,h)
 if(problem)throw Error(problem)
 if(w===W&&h===H)return
 const rect=placement(kind,w,h,anchor),next=[]
 try{
  for(const [i,old] of layers.entries()){
   const c=newCanvas(w,h),ctx=ctxOf(c)
   if(!ctx)throw Error('メモリ不足')
   const {name,mode,opacity,locked,visible}=old
   next.push({c,ctx,name,mode,opacity,locked,visible})
   paintResized(ctx,old.c,rect,w,h,white&&i===0,smooth)
   if(ctx.isContextLost?.())throw Error('メモリ不足')
  }
 }catch(error){
  for(const l of next){l.c.width=1;l.c.height=1}
  throw Error('新しいサイズを確保できませんでした。サイズを小さくしてください。')
 }
 const bytes=4*layers.length*W*H
 const resized=swapDimensions({w,h,layers:next,active:next[layers.indexOf(active)]})
 record({resized,bytes})
 edited();showSelected()
 toast(w+' × '+h+' px に変更しました')
}
const sizeLabels=['左上','上中央','右上','左中央','中央','右中央','左下','下中央','右下']
function sizeDialog(kind='canvas'){
 if(!editable())return
 const base=layers[0],canWhite=base.visible&&base.opacity===100
 let width=W,height=H,anchor=4,locked=true,smooth=S.aa,white=canWhite&&base.name==='背景'
 const buttons=(values,attr)=>values.map(([key,label])=>'<button type="button" data-'+attr+'="'+key+'">'+label+'</button>').join('')
 modal('サイズ変更',`
 <div id="sizer">
  <div class="resizeModes">
   <button type="button" id="boundsMode">キャンバス</button>
   <button type="button" id="imageMode">画像の拡大・縮小</button>
  </div>
  <p id="modeInfo"></p>
  <div class="resizeFields">
   <label>幅 <small>px</small><input type="number" min="1" max="4096" required inputmode="numeric" id="widthPx"></label>
   <button type="button" id="joinSize"></button>
   <label>高さ <small>px</small><input type="number" min="1" max="4096" required inputmode="numeric" id="heightPx"></label>
  </div>
  <div id="canvasShortcuts" class="resizeActions">
   <button type="button" id="reduceMargin">四辺 −50 px</button>
   <button type="button" id="addMargin">四辺 ＋50 px</button>
   <select aria-label="定型サイズ" id="sizeList">
    <option value="">定型サイズ</option>
    <option>512 × 512</option><option>1080 × 1080</option><option>1440 × 1440</option>
    <option>1920 × 1080</option><option>1080 × 1920</option>
    <option>1200 × 1800</option><option>2048 × 2048</option>
   </select>
  </div>
  <div id="scaleShortcuts" class="resizeActions">
   <label class="factorField"><input aria-label="画像の拡大率" type="number" min="0.01" step="any" inputmode="decimal" id="factor">%</label>
   ${buttons([[50,'50%'],[75,'75%'],[125,'125%'],[150,'150%'],[200,'200%']],'scale')}
  </div>
  <div id="resizeLayout">
   <div id="resultBox" class="checkers"><canvas id="result" aria-label="サイズ変更後のプレビュー"></canvas></div>
   <div id="anchorBox">
    <strong>基準位置</strong>
    <div id="anchors">${sizeLabels.map((name,i)=>'<button type="button" aria-label="'+name+'" title="'+name+'" data-anchor="'+i+'"><i></i></button>').join('')}</div>
   </div>
   <div id="pixelOptions">
    <strong>補間方法</strong>
    <button id="soften" type="button">なめらか</button>
    <button id="nearest" type="button">ドット絵</button>
   </div>
  </div>
  <div id="whitespace" class="row"><span>追加する余白</span><button id="clearPad" type="button">透明</button><button id="whitePad" type="button">白</button></div>
  <div class="beforeAfter"><span id="newArea"></span><button type="button" id="resetSize">${icon('reset')}元のサイズ</button></div>
  <p id="resizeNote" aria-live="polite"></p>
 </div>`,'適用',()=>{
  if(!editable())return false
  const err=checkDimensions(width,height)
  if(err||width===W&&height===H)return false
  try{changeDimensions({kind,w:width,h:height,anchor,white:kind==='canvas'&&white,smooth:kind==='scale'&&smooth})}
  catch(e){$('resizeNote').textContent=e.message;$('resizeNote').className='warn';return false}
 })
 const shell=$('sizer').closest('dialog')
 shell.classList.add('sizeDialog')
 shell.addEventListener('close',()=>shell.classList.remove('sizeDialog'),{once:true})
 const wi=$('widthPx'),hi=$('heightPx'),factor=$('factor'),result=$('result')
 flatten()
 function refresh(focus=null){
  const scale=kind==='scale',problem=checkDimensions(width,height),unchanged=width===W&&height===H
  const padded=!scale&&(width>W||height>H),cropped=!scale&&(width<W||height<H)
  const rect=placement(kind,width,height,anchor)
  if(focus!==wi)wi.value=width||''
  if(focus!==hi)hi.value=height||''
  if(focus!==factor)factor.value=width>0&&height>0&&(locked||height===Math.round(H*width/W))?+(100*width/W).toFixed(2):''
  factor.placeholder='—';factor.disabled=!scale
  $('canvasShortcuts').hidden=scale;$('scaleShortcuts').hidden=!scale
  $('anchorBox').hidden=scale;$('pixelOptions').hidden=!scale
  $('whitespace').hidden=scale||!canWhite
  setActive($('boundsMode'),!scale);setActive($('imageMode'),scale)
  $('modeInfo').textContent=scale?'全レイヤーの絵をまとめて拡大・縮小します。':'絵の大きさを保ったまま、余白を増減します。'
  const link=$('joinSize')
  link.title=!scale?'幅と高さを交換':locked?'縦横比を固定中。タップで解除':'縦横比を固定する'
  link.setAttribute('aria-label',link.title)
  link.innerHTML=scale?icon(locked?'lock':'unlock'):icon('swap')
  link.classList.toggle('active',scale&&locked)
  if(scale)link.setAttribute('aria-pressed',String(locked));else link.removeAttribute('aria-pressed')
  $('reduceMargin').disabled=width<=100||height<=100
  $('addMargin').disabled=!!checkDimensions(width+100,height+100)
  for(const el of $('anchors').children)setActive(el,+el.dataset.anchor===anchor)
  for(const el of $('scaleShortcuts').querySelectorAll('button')){
   const k=+el.dataset.scale/100,sw=Math.max(1,Math.round(W*k)),sh=Math.max(1,Math.round(H*k))
   el.title=checkDimensions(sw,sh)||sw+' × '+sh+' px';el.disabled=!!checkDimensions(sw,sh);setActive(el,width===sw&&height===sh)
  }
  setActive($('soften'),smooth);setActive($('nearest'),!smooth)
  setActive($('whitePad'),white);setActive($('clearPad'),!white)
  $('newArea').textContent='変更前　'+W+' × '+H+' px'
  $('yes').disabled=!!problem||unchanged
  const note=$('resizeNote')
  note.className=problem?'warn':cropped?'crop':''
  note.textContent=problem||(cropped?'枠の外は切り取られます。基準位置を確認してください。':padded?(white?'最下層の追加部分だけを白で塗ります。':'追加部分は透明になります。'):scale?(locked?'縦横比を固定しています。':'幅と高さを個別に変更できます。'):'基準位置で絵を残す場所を選べます。')
  if(!problem&&scale&&unchanged){
   const maxPercent=Math.floor(100*Math.min(4096/W,4096/H,Math.sqrt(Math.min(6291456,28e6/layers.length)/(W*H))))
   note.textContent=(locked?'縦横比を固定中':'縦横比の固定なし')+'  ／  一括拡大は最大 '+maxPercent+'% が目安です。'
  }
  result.hidden=!!problem
  if(problem)return
  const k=Math.min(520/width,290/height)
  result.width=Math.max(1,Math.round(width*k));result.height=Math.max(1,Math.round(height*k))
  const ctx=result.getContext('2d')
  ctx.scale(result.width/width,result.height/height)
  ctx.beginPath();ctx.rect(0,0,width,height);ctx.clip()
  paintResized(ctx,display,rect,width,height,!scale&&white,!scale||smooth)
 }
 function reset(){width=W;height=H;anchor=4;refresh()}
 function percent(n,focus=null){
  if(!Number.isFinite(n)||n<=0){width=height=0}
  else{width=Math.max(1,Math.round(W*n/100));height=Math.max(1,Math.round(H*n/100))}
  refresh(focus)
 }
 for(const el of [wi,hi,factor])el.onfocus=()=>el.select()
 wi.oninput=()=>{width=+wi.value;if(kind==='scale'&&locked)height=width>0?Math.max(1,Math.round(width*H/W)):0;refresh(wi)}
 hi.oninput=()=>{height=+hi.value;if(kind==='scale'&&locked)width=height>0?Math.max(1,Math.round(height*W/H)):0;refresh(hi)}
 factor.oninput=()=>percent(+factor.value,factor)
 $('joinSize').onclick=()=>{
  if(kind==='canvas')[width,height]=[height,width]
  else{locked=!locked;if(locked)height=Math.max(1,Math.round(width*H/W))}
  refresh()
 }
 $('sizeList').onchange=e=>{if(e.target.value){[width,height]=e.target.value.split(' × ').map(Number);e.target.selectedIndex=0;refresh()}}
 $('addMargin').onclick=()=>{anchor=4;width+=100;height+=100;refresh()}
 $('reduceMargin').onclick=()=>{anchor=4;width-=100;height-=100;refresh()}
 for(const b of $('anchors').children)b.onclick=()=>{anchor=+b.dataset.anchor;refresh()}
 for(const b of $('scaleShortcuts').querySelectorAll('button'))b.onclick=()=>percent(+b.dataset.scale)
 $('clearPad').onclick=()=>{white=false;refresh()}
 $('whitePad').onclick=()=>{white=true;refresh()}
 $('soften').onclick=()=>{smooth=true;refresh()}
 $('nearest').onclick=()=>{smooth=false;refresh()}
 $('boundsMode').onclick=()=>{if(kind!=='canvas'){kind='canvas';reset()}}
 $('imageMode').onclick=()=>{if(kind!=='scale'){kind='scale';reset()}}
 $('resetSize').onclick=reset
 refresh()
}
$('resizeDoc').onclick=()=>sizeDialog()

// Display-only controls, separate from resampling and from the undo history.
const zoomPanel=document.createElement('div')
zoomPanel.id='zoomSheet';zoomPanel.hidden=true;zoomPanel.setAttribute('role','dialog')
zoomPanel.setAttribute('aria-label','表示倍率')
zoomPanel.innerHTML=`
 <div class="row"><strong>表示倍率</strong><div class="grow"></div><input type="number" inputmode="decimal" aria-label="表示倍率（％）" id="zInput" min="1" max="6400" step="any"><span>%</span>
 <button id="zClose" title="閉じる" aria-label="閉じる">${icon('x')}</button></div>
 <input type="range" id="zSlide" min="0" max="1000" aria-label="表示倍率スライダー">
 <div class="resizeActions">${[25,50,100,200,400].map(n=>'<button data-z="'+n+'">'+n+'%</button>').join('')}</div>
 <button id="zFit">${icon('fit')}全体を表示</button>`
document.body.append(zoomPanel)
const zi=$('zInput'),zs=$('zSlide')
function hideZoom(){
 zoomPanel.hidden=true;$('zoom').setAttribute('aria-expanded','false');$('zoom').classList.remove('active')
}
function syncZoom(){
 if(zoomPanel.hidden)return
 zi.min=Math.max(1,Math.min(4,Math.ceil(fitLevel()*100)))
 if(document.activeElement!==zi)zi.value=+(V.z*100).toFixed(1)
 zs.value=1000*Math.log(V.z*100/+zi.min)/Math.log(6400/+zi.min);fillSlider(zs)
 zs.setAttribute('aria-valuetext',+(V.z*100).toFixed(1)+'%')
 for(const b of zoomPanel.querySelectorAll('[data-z]'))setActive(b,Math.abs(+b.dataset.z-V.z*100)<.01)
}
function locateZoom(){
 const r=$('zoom').getBoundingClientRect(),area=$('studio').getBoundingClientRect()
 const top=$('top').getBoundingClientRect().top+5
 const space=Math.min(area.bottom,window.visualViewport?.height||innerHeight)
 zoomPanel.style.maxHeight=Math.max(0,space-top-5)+'px'
 zoomPanel.style.left=clamp(r.left+r.width/2-zoomPanel.offsetWidth/2,area.left+5,area.right-zoomPanel.offsetWidth-5)+'px'
 zoomPanel.style.top=Math.max(top,Math.min(r.top,space)-zoomPanel.offsetHeight-5)+'px'
}
$('zoom').onclick=()=>{
 if(!ready||gesture)return
 hideMenu();$('shield').hidden=zoomPanel.hidden=false
 $('zoom').setAttribute('aria-expanded','true');$('zoom').classList.add('active')
 syncZoom();locateZoom()
}
$('zClose').onclick=()=>{hideMenu();$('zoom').focus()}
$('zFit').onclick=()=>{fit();hideMenu()}
for(const b of zoomPanel.querySelectorAll('[data-z]'))b.onclick=()=>{zoomTo(+b.dataset.z/100);hideMenu()}
zi.onfocus=()=>zi.select()
zi.oninput=()=>{if(zi.value!==''&&zi.validity.valid){zoomTo(+zi.value/100);syncZoom()}}
zi.onblur=()=>{if(zi.value!=='')zoomTo(clamp(+zi.value,+zi.min,6400)/100);zi.value=+(V.z*100).toFixed(1)}
zi.onkeydown=e=>{if(e.key==='Enter'){zi.blur();hideMenu()}if(e.key==='Escape'){zi.value='';zi.blur();hideMenu()}}
zs.oninput=()=>{zoomTo(+zi.min/100*(6400/+zi.min)**(zs.value/1000));syncZoom()}
zs.onkeydown=e=>{if(e.key==='Escape')hideMenu()}
window.addEventListener('resize',()=>{if(!zoomPanel.hidden)locateZoom()})
window.visualViewport?.addEventListener('resize',()=>{if(!zoomPanel.hidden)locateZoom()})
