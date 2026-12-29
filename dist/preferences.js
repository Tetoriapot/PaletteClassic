'use strict'
const environmentDefaults={
 startBlank:false,startWidth:1440,startHeight:1440,customZoom:false,zoomLow:25,zoomHigh:100,
 background:'#e4e6ef',checkA:'#e7e9ef',checkB:'#ffffff',undoCount:60,infoTop:false,eraser:'brush',
 confirmName:false,confirmExit:false,titleOnly:false,autoFocus:false,transparentEraser:false,
 cursor:true,cursorMin:5,eraseActive:true,
 grid:false,gridWidth:50,gridHeight:50,gridColor:'#0080ff',center:false,centerColor:'#ff00ff',
 pixelGrid:false,pixelZoom:800
}
const envRanges={
 startWidth:[1,4096],startHeight:[1,4096],zoomLow:[1,100],zoomHigh:[1,6400],undoCount:[2,200],
 cursorMin:[1,32768],gridWidth:[1,4096],gridHeight:[1,4096]
}
const pixelLevels=[200,300,400,500,600,800,1000,1200,1600,2400,3200,4800,6400]
const eraserModes={dot:'ドット',pen:'ペン',brush:'ブラシ',fill:'塗りつぶし'}
function readEnvironment(input){
 const env={...environmentDefaults}
 if(!input||typeof input!=='object'||Array.isArray(input))return env
 for(const [key,def] of Object.entries(env)){
  const v=input[key]
  if(typeof v!==typeof def)continue
  if(envRanges[key]){
   const [lo,hi]=envRanges[key]
   if(!Number.isInteger(v)||v<lo||v>hi)continue
  }else if(key==='pixelZoom'&&!pixelLevels.includes(v))continue
  else if(key==='eraser'&&!Object.hasOwn(eraserModes,v))continue
  else if(typeof def==='string'&&def.startsWith('#')&&!/^#[\da-f]{6}$/i.test(v))continue
  env[key]=v
 }
 if(env.startWidth*env.startHeight>6291456){
  env.startWidth=environmentDefaults.startWidth;env.startHeight=environmentDefaults.startHeight
 }
 return env
}
S.environment=readEnvironment(storedPrefs?.environment)

function zoomStep(z,direction){
 const env=S.environment
 if(!env.customZoom)return direction>0?z*1.25:z/1.25
 const low=z<1||(z===1&&direction<0)
 const next=Math.round((z+direction*(low?env.zoomLow:env.zoomHigh)/100)*1e8)/1e8
 return low?Math.min(next,1):Math.max(next,1)
}
function eraserLabel(){
 const mode=S.environment.eraser
 return tools.eraser+(mode==='brush'?'':'・'+eraserModes[mode])
}
function transparentPick(){
 if(S.environment.transparentEraser){setTool('eraser');return true}
 toast('透明な部分です');return false
}
const originalTitle=document.title
function workspaceBackground(){
 const color=S.environment.background
 return S.theme==='dark'&&color===environmentDefaults.background?'#13161e':color
}
function applyTheme(){
 const dark=S.theme==='dark',button=$('themeToggle')
 document.documentElement.dataset.theme=S.theme
 stage.style.backgroundColor=workspaceBackground()
 document.querySelector('meta[name="theme-color"]').content=dark?'#20232d':'#5353bf'
 button.innerHTML=icon(dark?'sun':'moon')
 button.title=dark?'ライトモードに切り替え':'ダークモードに切り替え'
 button.setAttribute('aria-label',button.title)
}
$('themeToggle').onclick=()=>{
 S.theme=S.theme==='dark'?'light':'dark'
 applyTheme();prefs()
}
applyTheme()
function updateTitle(){document.title=S.environment.titleOnly?docName:originalTitle}
function warnOnExit(e){
 if(ready&&(gesture||latestSaved!==revision)){
  e.preventDefault();e.returnValue=true
 }
}
stage.addEventListener('pointerenter',e=>{
 if(S.environment.autoFocus&&e.pointerType!=='touch'&&!$('dialog').open&&$('menu').hidden&&
    !document.activeElement.matches('input,select,textarea'))stage.focus({preventScroll:true})
})
function applyEnvironment(){
 const env=S.environment
 historyLimit=env.undoCount;trimHistory()
 stage.style.backgroundColor=workspaceBackground()
 document.documentElement.style.setProperty('--check-a',env.checkA)
 document.documentElement.style.setProperty('--check-b',env.checkB)
 $('cursor').style.display='none'
 if(env.infoTop)$('top').append($('autosave'))
 else $('status').prepend($('autosave'))
 if(env.confirmExit)window.addEventListener('beforeunload',warnOnExit)
 else window.removeEventListener('beforeunload',warnOnExit)
 updateTitle()
 if(tool==='eraser')setTool(tool)
 renderGrid()
}

// Draw on a viewport-sized surface, never on the composite or a layer.
function renderGrid(){
 const env=S.environment,c=$('gridOverlay'),z=V.z
 const pixels=env.pixelGrid&&z*100>=env.pixelZoom
 const width=stage.clientWidth,height=stage.clientHeight
 c.hidden=!(env.grid||env.center||pixels)||!width||!height
 if(c.hidden)return
 sizeViewport(c,width,height)
 const ctx=c.getContext('2d')
 ctx.clearRect(0,0,c.width,c.height)
 ctx.save()
 transformViewport(ctx,c,width,height)
 ctx.beginPath();ctx.rect(0,0,W,H);ctx.clip()
 ctx.lineWidth=1/z
 function lines(dx,dy,color,alpha){
  ctx.strokeStyle=color;ctx.globalAlpha=alpha;ctx.beginPath()
  // Skip a family of lines if its spacing is too small to resolve on screen.
  if(dx*z>=2)for(let x=dx;x<W;x+=dx){ctx.moveTo(x,0);ctx.lineTo(x,H)}
  if(dy*z>=2)for(let y=dy;y<H;y+=dy){ctx.moveTo(0,y);ctx.lineTo(W,y)}
  ctx.stroke()
 }
 if(pixels)lines(1,1,env.gridColor,.38)
 if(env.grid)lines(env.gridWidth,env.gridHeight,env.gridColor,.8)
 if(env.center){
  ctx.globalAlpha=1;ctx.strokeStyle=env.centerColor;ctx.beginPath()
  ctx.moveTo(W/2,0);ctx.lineTo(W/2,H);ctx.moveTo(0,H/2);ctx.lineTo(W,H/2);ctx.stroke()
 }
 ctx.restore()
}
// 拡大表示とグリッドには同じ画素密度と座標変換を使う。
function sizeViewport(c,width,height){
 const ratio=Math.min(window.devicePixelRatio||1,2)
 const w=Math.round(width*ratio),h=Math.round(height*ratio)
 if(c.width!==w)c.width=w
 if(c.height!==h)c.height=h
}
function transformViewport(ctx,c,width,height){
 ctx.scale(c.width/width,c.height/height)
 ctx.translate(width/2+V.x,height/2+V.y)
 ctx.rotate(V.a);ctx.scale(V.flip?-V.z:V.z,V.z);ctx.translate(-W/2,-H/2)
}
function gridMenuItems(){
 return [['grid','グリッド'],['center','中央十字線'],['pixelGrid','1pxグリッド']].map(([key,label])=>{
  const enabled=S.environment[key]
  return [enabled?'check':'grid',label,()=>{
   S.environment[key]=!enabled;renderGrid();prefs()
  },false,enabled]
 })
}

function envCheck(key,label){
 return '<label class="envCheck"><input type="checkbox" id="env-'+key+'" data-pref="'+key+'">'+label+'</label>'
}
function envNumber(key,label){
 const [lo,hi]=envRanges[key]
 return '<label class="envField">'+label+'<input id="env-'+key+'" data-pref="'+key+'" type="number" min="'+lo+'" max="'+hi+'" inputmode="numeric" required></label>'
}
function envColor(key,label){
 return '<label class="envField">'+label+'<input id="env-'+key+'" data-pref="'+key+'" type="color"></label>'
}
function envSelect(key,label,options){
 return '<label class="envField">'+label+'<select id="env-'+key+'" data-pref="'+key+'">'+
  Object.entries(options).map(([value,text])=>'<option value="'+value+'">'+text+'</option>').join('')+'</select></label>'
}
function populatePreferences(){
 for(const field of content.querySelectorAll('[data-pref]')){
  const value=S.environment[field.dataset.pref]
  if(field.type==='checkbox')field.checked=value
  else if(field.dataset.pref==='background')field.value=workspaceBackground()
  else field.value=value
 }
}
function savePreferences(){
 for(const field of content.querySelectorAll('[data-pref]')){
  const key=field.dataset.pref
  // Saving other options must not turn the theme's default surround into a custom color.
  if(key==='background'&&field.value===workspaceBackground())continue
  if(field.type==='checkbox')S.environment[key]=field.checked
  else if(typeof S.environment[key]==='boolean')S.environment[key]=field.value==='true'
  else if(typeof S.environment[key]==='number')S.environment[key]=+field.value
  else S.environment[key]=field.value
 }
 applyEnvironment();prefs()
}
function gridDialog(){
 modal('グリッド設定','<div class="envPanel">'+
  '<fieldset><legend>グリッド線</legend>'+envCheck('grid','グリッドを表示')+
  '<div class="envPair">'+envNumber('gridWidth','幅（px）')+envNumber('gridHeight','高さ（px）')+'</div>'+
  envColor('gridColor','線の色')+'</fieldset>'+
  '<fieldset><legend>イメージ中央十字線</legend>'+envCheck('center','中央十字線を表示')+envColor('centerColor','十字線の色')+'</fieldset>'+
  '<fieldset><legend>1pxグリッドの表示条件</legend>'+envCheck('pixelGrid','1pxグリッドを表示')+
  envSelect('pixelZoom','表示倍率',Object.fromEntries(pixelLevels.map(z=>[z,z+'% 以上'])))+'</fieldset>'+
  '<p>補助線は画面にだけ表示します。書き出す画像には入りません。</p></div>','OK',savePreferences)
 populatePreferences()
}
function environmentDialog(){
 const general='<fieldset><legend>新規・起動時のサイズ</legend>'+
  '<div class="envPair">'+envNumber('startWidth','幅（px）')+envNumber('startHeight','高さ（px）')+'</div>'+
  envCheck('startBlank','復元する作品がないときは白紙で起動')+
  '<p id="envError" role="alert" hidden></p></fieldset>'+
  '<fieldset><legend>表示倍率の＋と－</legend>'+envCheck('customZoom','1段階の拡大・縮小幅を指定（％）')+
  '<div class="envPair">'+envNumber('zoomLow','100%まで')+envNumber('zoomHigh','100%から')+'</div></fieldset>'+
  envColor('background','キャンバス背景色')+
  '<div class="envPair">'+envColor('checkA','市松模様の色1')+envColor('checkB','色2')+'</div>'+
  envNumber('undoCount','取り消し回数（2〜200）')+
  envSelect('infoTop','保存情報の位置',{false:'画面下',true:'ツールバー右端'})+
  envSelect('eraser','消しゴムの種類',eraserModes)
 const behavior='<fieldset><legend>保存と終了</legend>'+
  envCheck('confirmName','同じ名前で再度書き出すときに確認')+
  envCheck('confirmExit','自動保存前にページを閉じるときに確認')+
  '<p>終了時の確認はブラウザによって表示されないことがあります。</p></fieldset>'+
  '<fieldset><legend>画面と描画</legend>'+
  envCheck('titleOnly','タブのタイトルに作品名だけを表示')+
  envCheck('autoFocus','ペンやマウスが描画領域に入ると自動で選択')+
  envCheck('transparentEraser','スポイトで透明部分を選んだら消しゴムに切り替える')+
  envCheck('cursor','ブラシサイズの円を表示')+envNumber('cursorMin','表示する最小直径（画面上のpx）')+
  envCheck('eraseActive','消しゴムの塗りつぶしで選択レイヤーだけを参照')+
  '<p>オフにすると表示中のレイヤーを合成した色で範囲を決めます。消すのは選択レイヤーだけです。</p></fieldset>'
 const tablet='<label>指の操作<select id="touchMode"><option value="auto">ペンを検出したら移動に切り替え</option>'+
  '<option value="pan">移動</option><option value="draw">描画</option></select></label>'+pressureFields()
 modal('環境設定','<div id="envTabs" role="group" aria-label="設定の分類">'+
  ['基本','動作','タブレット'].map(name=>'<button type="button">'+name+'</button>').join('')+'</div>'+
  [general,behavior,tablet].map(body=>'<div class="envPanel" hidden>'+body+'</div>').join(''),'OK',()=>{
   if(!validDims(+$('env-startWidth').value,+$('env-startHeight').value)){
    select(0)
    $('envError').textContent='合計629万画素以内になるように幅か高さを小さくしてください。'
    $('envError').hidden=false;$('env-startWidth').focus();return false
   }
   const mode=$('touchMode').value
   if(mode!=='auto'||!S.autoFinger)S.finger=mode!=='pan'
   S.autoFinger=mode==='auto'
   applyPressureFields();savePreferences()
  })
 const panels=Array.from(content.querySelectorAll('.envPanel'))
 const tabs=Array.from($('envTabs').children)
 function select(i){
  panels.forEach((panel,j)=>{panel.hidden=i!==j;setActive(tabs[j],i===j)})
 }
 tabs.forEach((b,i)=>b.onclick=()=>select(i))
 panels.forEach((panel,i)=>panel.addEventListener('invalid',()=>select(i),true))
 populatePreferences();select(0)
 $('env-zoomLow').oninput=$('env-zoomHigh').oninput=()=>{$('env-customZoom').checked=true}
 $('touchMode').value=S.autoFinger?'auto':S.finger?'draw':'pan'
 setupPressureFields()
}
