'use strict'
let db=null,saveId,epoch=0,writeSeq=0,latestSaved=0,savingRevision=null
const dialog=$('dialog'),content=$('content')
function modal(title,html,ok='',submit=()=>true,secondary='キャンセル'){
 hideMenu();$('title').textContent=title;content.innerHTML=html
 $('actions').innerHTML=ok?'<button type="button" id="no"></button><button class="primary" type="submit" id="yes"></button>':''
 if(ok){
  $('no').textContent=secondary;$('yes').textContent=ok
  $('no').onclick=()=>dialog.close()
 }
 $('form').onsubmit=e=>{e.preventDefault();if(submit()!==false)dialog.close()}
 if(!dialog.open)dialog.showModal()
}
$('cancel').onclick=()=>dialog.close()
function onBackdrop(e){
 const r=dialog.getBoundingClientRect()
 return e.target===dialog&&(e.clientX<r.left||e.clientY<r.top||e.clientX>r.right||e.clientY>r.bottom)
}
let backdropDown=false
dialog.onpointerdown=e=>{backdropDown=onBackdrop(e)}
dialog.onclick=e=>{
 if(backdropDown&&onBackdrop(e))dialog.close()
 backdropDown=false
}
function question(title,description,ok,action){
 modal(title,'<p></p>',ok,()=>{dialog.close();action();return false});content.firstChild.textContent=description
}
function rename(layer){
 const input='<label>名前<input type="text" id="newTitle" maxlength="48" required></label>'
 modal(layer?'レイヤー名を変更':'作品名を変更',input,'変更',()=>{
  const val=$('newTitle').value.trim()
  if(!val)return false
  if(layer){remember();active.name=val}else{docName=$('docName').textContent=val;updateTitle()}
  edited()
 })
 $('newTitle').value=layer?active.name:docName;$('newTitle').focus();$('newTitle').select()
}
$('rename').onclick=()=>rename(false);$('layerEdit').onclick=()=>rename(true)
$('pressureRange').onclick=$('pressurePrefs').onclick=()=>{
 modal('筆圧の設定',pressureFields(),'適用',()=>{applyPressureFields();prefs()})
 setupPressureFields()
}
const pressureRows=[
 {name:'太さ',toggle:'ps',low:'ms',high:'maxSize',minKey:'minSize',key:'size'},
 {name:'濃度',toggle:'pd',low:'md',high:'maxDensity',minKey:'minDensity',key:'density'}
]
function pressureFields(){
 const field=(id,label)=>'<input type="number" min="0" max="100" id="'+id+'" aria-label="'+label+'（%）" inputmode="numeric" required>'
 const rows=pressureRows.map(({name,toggle,low,high})=>
  '<div><label>'+name+'<input type="checkbox" role="switch" id="'+toggle+'" aria-label="筆圧を'+name+'に反映"></label>'+
  '<output id="'+toggle+'Value" for="'+low+' '+high+'"></output></div>'+
  field(low,name+'の最小値')+field(high,name+'の最大値')).join('')
 return (
 '<div class="pressureGrid"><span>筆圧を反映</span><span>最小（%）</span><span>最大（%）</span>'+rows+'</div>'+
 '<p id="rangeError" role="alert" hidden></p>'+
 '<label>筆圧カーブ<select id="curve"><option value="0.5">軽い力で太く・濃く</option><option value="1">標準</option><option value="1.8">強く押したときに太く・濃く</option></select></label>'+
 '<div class="row" id="trialRow"><h3 style="margin:0">試し描き</h3><output id="readP">ペン・指で入力</output><button id="pz" type="button">消去</button></div>'+
 '<canvas id="trial" width="720" height="216"></canvas>'+
 '<p class="trialHelp">現在のサイズと濃度が100%です。両方をオフにすると筆圧は無効になります。試し描きは作品に残りません。</p>')
}
function pressureLimits(){
 return {minSize:+$('ms').value/100,maxSize:+$('maxSize').value/100,
  minDensity:+$('md').value/100,maxDensity:+$('maxDensity').value/100,curve:+$('curve').value}
}
function applyPressureFields(){
 if(S.pressure||$('ps').checked||$('pd').checked)setPressureTargets($('ps').checked,$('pd').checked)
 Object.assign(S,pressureLimits())
 updateControls()
}
function setupPressureFields(){
 $('ps').checked=S.pressureSize&&S.pressure;$('pd').checked=S.pressureDensity&&S.pressure
 $('curve').value=S.curve
 function showRanges(){
  let error=''
  for(const {name,toggle,low,high,key} of pressureRows){
   const min=$(low),max=$(high),out=$(toggle+'Value')
   const inverted=min.valueAsNumber>max.valueAsNumber
   max.setCustomValidity(inverted?name+'の最大値を最小値以上にしてください。':'')
   if(!min.validity.valid||!max.validity.valid){
    error ||= inverted?max.validationMessage:name+'は0〜100の整数で指定してください。'
    out.textContent='—'
    continue
   }
   const value=n=>key==='size'?+(S.size*n/100).toFixed(2):Math.round(S.density*n/100)
   out.textContent=($(toggle).checked?value(min.value)+'〜'+value(max.value):S[key])+(key==='size'?' px':'')
  }
  $('rangeError').hidden=!error;$('rangeError').textContent=error
 }
 for(const {toggle,low,high,minKey} of pressureRows){
  $(low).value=Math.round(S[minKey]*100)
  $(high).value=Math.round(S[high]*100)
  $(toggle).onchange=showRanges
  for(const el of [$(low),$(high)]){
   el.onfocus=()=>el.select()
   el.oninput=showRanges
  }
 }
 showRanges()
 const c=$('trial'),ctx=ctxOf(c)
 let stroke=null,owner=null
 function point(e,ending=false){
  const r=c.getBoundingClientRect()
  sampleInk(stroke,e,v=>({x:(v.clientX-r.left)*c.width/r.width,y:(v.clientY-r.top)*c.height/r.height}),ending)
  $('readP').textContent=e.pointerType==='pen'?'筆圧 '+Math.round(stroke.contact.p*100)+'%':(e.pointerType==='touch'?'指':'マウス')+'・一定'
 }
 c.onpointerdown=e=>{
  if(stroke){
   if(e.pointerType!=='pen'||owner===touchPen||(e.pointerId!==owner&&c.hasPointerCapture(owner)))return
   stroke.flush();stroke.finish();stroke=null;owner=null
  }
  if(!$('form').reportValidity())return
  e.preventDefault();owner=e.pointerId
  if(owner!==touchPen)c.setPointerCapture(owner)
  const pen=e.pointerType==='pen'
  const cfg={...settings(),...pressureLimits(),pressureSize:pen&&$('ps').checked,pressureDensity:pen&&$('pd').checked,
   size:clamp(S.size*2,4,94)}
  stroke=new FreehandStroke(ctx,cfg);point(e)
 }
 c.onpointermove=e=>{if(stroke&&e.pointerId===owner)point(e)}
 c.onpointerup=c.onpointercancel=c.onlostpointercapture=e=>{
  if(!stroke||e.pointerId!==owner||e.type==='lostpointercapture'&&c.hasPointerCapture(owner))return
  if(e.type==='pointerup'){point(e,true);stroke.flush()}
  stroke.finish();stroke=null;owner=null
 }
 bindStylus(c,()=>owner,()=>true)
 $('pz').onclick=()=>{ctx.clearRect(0,0,c.width,c.height);$('readP').textContent='ペン・指で入力'}
}
let updateWaiting=false
function syncUpdates(waiting=updateWaiting){
 updateWaiting=waiting
 const button=$('updates'),unread=S.seenRelease!==$('releaseNotes').dataset.release
 button.classList.toggle('notice',waiting||unread)
 button.title=waiting?'更新情報（新版の準備完了）':unread?'更新情報（未読）':'更新情報'
 button.setAttribute('aria-label',button.title)
 if($('pendingUpdate'))$('pendingUpdate').hidden=!waiting
}
$('updates').onclick=()=>{
 modal('更新情報',$('releaseNotes').innerHTML)
 const release=$('releaseNotes').dataset.release
 if(S.seenRelease!==release){S.seenRelease=release;prefs()}
 syncUpdates()
}
syncUpdates()
$('help').onclick=()=>{
 modal('Palette Classic の使い方',
 '<h3>白紙から描く</h3><p>「新規」でサイズと背景を選べます。サンプルの目のマークを押すと、背景だけ残して絵を隠せます。</p>'+
 '<h3>ツールと形状</h3><p>左上でツールを選び、その下で形状を選びます。鉛筆は丸・四角・ひし形を選べます。水彩は水の量と混色を調整できます。「指」は色を引き延ばします。画面移動とスポイトはキャンバスの上にあります。</p>'+
 '<p>連続直線・集中線・曲線は順に点を打ちます。ベジェ曲線は始点と終点を指定し、制御点を追加します。点をドラッグして調整し、「確定」を押します。</p>'+
 '<h3>選択範囲に色や文字を入れる</h3><p>「範囲選択」で囲んでからツールを切り替えます。中を塗るときは塗りの長方形や楕円を選びます。「選択解除」で全体に描けます。</p>'+
 '<p>フリーハンドでは、グラデーションはドラッグで方向を決め、塗りつぶしは開始点をタップします。テキストは置く位置をタップして、文字を入力するか貼り付けます。</p>'+
 '<h3>サイズと表示倍率を変える</h3><p>作品名の横にある寸法をタップします。「キャンバス」では絵の位置を決めて余白を調整できます。外にはみ出す部分は切り取られます。「画像の拡大・縮小」では全レイヤーを一緒に変形します。表示倍率だけを変えるときは画面下の％をタップしてください。</p>'+
 '<h3>ブラシを登録する</h3><p>数値をタップしてサイズ 1〜512 px、濃度 0〜255 を入力します。「＋ 登録」を押して枠を選ぶか、枠を長押しすると上書きできます。上段はサイズ、下段は濃度です。</p>'+
 '<h3>線を調整する</h3><p>筆圧Sで太さ、筆圧Aで濃度を変えられます。右下の「筆圧」でそれぞれの最小値と最大値を指定します。「形状/柔」は縁をぼかし、「曲線」は線の角を丸めます。「補正」を上げると手ブレを抑えます。ドット絵では「形状/柔」と「曲線」をオフにし、「補正」を0にします。</p>'+
 '<h3>色と補助線</h3><p>右側の「カラー」で拡張パレットを選び、右の2列で色相、左のマスで描画色を選びます。「環境」から背景色やグリッドの間隔、色、表示条件を変えられます。</p>'+
 '<h3>色を調整する・縁を付ける</h3><p>変更するレイヤーを選び、上部の「カラー」か「描写」→「縁取り」を開きます。縁だけを別に描くには、空のレイヤーを選んでから「判定レイヤー」に元の絵を指定します。選択範囲があるときは、その内側だけが変わります。</p>'+
 '<h3>ペンと指の使い分け</h3><p>初めてペンを検出すると指が移動用になります。「指で描く」で切り替えられます。ドット絵の場合はアンチエイリアスと筆圧をオフにします。</p>'+
 '<h3>画面を動かす</h3><p>2本指で拡大・移動・回転、2本指タップで取り消し、3本指タップでやり直し。下の全体表示で向きを戻します。小さな画面では左右上のボタンでパネルを開きます。</p>'+
 '<h3>資料と仕上がりを見る</h3><p>上部の画像アイコンは資料用、目のアイコンは作品用です。小窓の上部をドラッグして移動し、右下でサイズを調整します。小窓のスポイトで色を拾えます。</p>'+
 '<h3>作品を残す</h3><p>このブラウザに最後の1作品を自動保存します。新規作成や別の作品を開く前に「保存」からレイヤー付きの作品ファイルを書き出してください。資料と履歴は含みません。</p>'+
 '<h3>キーボード</h3><p>B ペン ／ E 消しゴム ／ I スポイト ／ G 塗りつぶし ／ 空白キーで移動 ／ [ ] サイズ変更 ／ X 色交換 ／ 0 全体表示</p>')
}
function hideMenu(){
 const keyboard=$('menu').contains(document.activeElement)
 hideZoom();$('menu').hidden=$('shield').hidden=true
 for(const b of document.querySelectorAll('[data-menu].active')){
  b.classList.remove('active');b.setAttribute('aria-expanded','false')
  if(keyboard)b.focus({preventScroll:true})
 }
}
$('shield').onpointerdown=e=>{e.preventDefault();hideMenu()}
function showMenu(el){
 const actions={
  color:colorMenuItems(),
  draw:[['circle','縁取り',()=>filterDialog('outline')]],
  environment:[['sliders','環境設定',environmentDialog],['grid','グリッド設定',gridDialog],null,...gridMenuItems()],
  file:[['fileplus','新規キャンバス',newDialog],['expand','サイズ変更',()=>sizeDialog()],['open','作品・画像を開く',()=>pickFile(false)],['import','画像をレイヤーに追加',()=>pickFile(true)],null,['save','保存・書き出し',saveDialog],['image','サンプルを開く',()=>confirmReplace(loadExample)],null,['help','使い方',()=>$('help').click()]],
  edit:[['undo','元に戻す',()=>historyStep(false),!past.length],['redo','やり直す',()=>historyStep(true),!future.length],null,['rect','キャンバスサイズ変更',()=>sizeDialog()],['expand','画像の拡大・縮小',()=>sizeDialog('scale')],null,['copy','レイヤーを複製',()=>addLayer(true)],['clear',$('clearLayer').title,()=>$('clearLayer').click(),active?.locked],['pencil','作品名を変更',()=>rename(false)]],
  view:[['image','イメージビュー',()=>$('refBtn').click()],['preview','プレビュー',()=>$('prevBtn').click()],null,['minus','縮小',()=>$('zoomOut').click()],['plus','拡大',()=>$('zoomIn').click()],['expand','100% 表示',()=>zoomTo(1)],['fit','全体を表示',()=>fit()],['flip','左右反転',()=>$('flip').click()],['rotate','右に90°回転',()=>$('rotate').click()],['focus','パネルの表示切替',()=>$('focus').click()]]
 }
 actions.view.push(null,...gridMenuItems())
 const menu=$('menu'),r=el.getBoundingClientRect()
 menu.replaceChildren()
 for(const row of actions[el.dataset.menu]){
  if(!row){menu.append(document.createElement('hr'));continue}
  const b=document.createElement('button')
  if(row[0])b.innerHTML=icon(row[0])
  b.append(row[1])
  if(row.length>4)setActive(b,row[4])
  b.onclick=()=>{hideMenu();row[2]()};b.disabled=!!row[3];menu.append(b)
 }
 el.classList.add('active');el.setAttribute('aria-expanded','true');menu.hidden=$('shield').hidden=false
 const area=$('studio').getBoundingClientRect()
 menu.style.left=Math.max(area.left+4,Math.min(r.x,area.right-menu.offsetWidth-4))+'px';menu.style.top=(r.bottom+3)+'px'
 menu.scrollTop=0
 menu.querySelector('button:not(:disabled)')?.focus({preventScroll:true})
}
document.querySelectorAll('[data-menu]').forEach(el=>el.onclick=()=>{if(ready)showMenu(el)})
function status(text,ok=false){
 const el=$('autosave')
 if(el.lastChild?.textContent===text&&!!el.querySelector('svg')===ok)return
 el.innerHTML=(ok?icon('check'):'')+'<span></span>';el.lastChild.textContent=text
}
function openDb(){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open('palette-classic-local',1)
  req.onupgradeneeded=()=>req.result.createObjectStore('documents')
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('blocked'))
 })
}
function loadLast(){
 return new Promise((resolve,reject)=>{
  const req=db.transaction('documents').objectStore('documents').get('latest')
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)
 })
}
function pngBlob(c,type='image/png'){return new Promise((resolve,reject)=>c.toBlob(blob=>blob?resolve(blob):reject(Error('書き出し失敗')),type,.94))}
// Reuse already encoded PNGs for unchanged layers during automatic saves.
function localData(l){
 if(!l.backup)l.backup=pngBlob(l.c).catch(err=>{delete l.backup;throw err})
 return l.backup
}
function serialize(json=false){
 const doc={format:'palette-classic',version:1,name:docName,w:W,h:H,selected:layers.indexOf(active)}
 return Promise.all(layers.map(async l=>{
  if(l.ctx.isContextLost?.())throw Error('レイヤーを読み取れません')
  const meta={name:l.name,mode:l.mode,opacity:l.opacity,locked:l.locked,visible:l.visible}
  const data=json?l.c.toDataURL('image/png'):await localData(l)
  if(json&&!data.startsWith('data:image/png;base64,iVBORw0KGgo'))throw Error('レイヤーを書き出せません')
  return {...meta,data}
 })).then(ls=>({...doc,layers:ls}))
}
async function saveLocal(){
 if(!db||!ready||savingRevision===revision)return
 if(gesture){queueSave();return}
 const mark=++writeSeq,rev=revision,docId=epoch
 savingRevision=rev
 status('保存中…')
 try{
  const doc=await serialize()
  if(mark!==writeSeq||epoch!==docId||rev!==revision)return
  const tx=db.transaction('documents','readwrite')
  tx.objectStore('documents').put(doc,'latest')
  await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=tx.onerror=reject})
  if(mark===writeSeq&&docId===epoch&&rev===revision){latestSaved=rev;status('端末に自動保存済み',true)}
 }catch{
  if(mark!==writeSeq||docId!==epoch||rev!==revision)return
  status('自動保存できません');toast('自動保存できません。「保存」で作品を書き出してください')
 }finally{if(mark===writeSeq)savingRevision=null}
}
function queueSave(){
 clearTimeout(saveId)
 if(!db){status('自動保存オフ');return}
 status('編集中');saveId=setTimeout(saveLocal,900)
}
function saveBeforeLeaving(){
 if(!ready)return
 endInput()
 if(latestSaved!==revision){clearTimeout(saveId);saveLocal()}
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)saveBeforeLeaving()})
window.addEventListener('pagehide',saveBeforeLeaving)
function imageFrom(url){
 return new Promise((res,rej)=>{
  const img=new Image();img.onload=()=>res(img);img.onerror=()=>rej(Error('画像を開けませんでした'));img.src=url
 })
}
async function decode(blob){
 const url=URL.createObjectURL(blob);try{return await imageFrom(url)}finally{URL.revokeObjectURL(url)}
}
function validDims(w,h){return Number.isInteger(w)&&Number.isInteger(h)&&w>=1&&h>=1&&w<=4096&&h<=4096&&w*h<=6291456}
function mount(w,h,title,factory,idx,source){
 if(!validDims(w,h))throw Error('長辺 4096 px、合計 629 万画素まで対応しています')
 const prevW=W,prevH=H;W=w;H=h
 let fresh
 try{fresh=factory()}catch(err){W=prevW;H=prevH;throw err}
 layers=fresh;active=layers[idx]||layers.at(-1)
 region=null;cancelPath()
 clearTimeout(saveId);epoch++;revision++;future.length=past.length=0
 display.width=W;display.height=H;docName=title;isExample=source==='example'
 updateTitle()
 $('docName').textContent=title;$('dims').textContent=W+' × '+H+' px'
 $('layerList').scrollTop=0
 hidePanels();fit();flatten();showLayers();window.refreshPreview();ready=true
 if(source==='restore'||source==='first'){latestSaved=revision;status(!db?'自動保存オフ':source==='restore'?'端末から復元':'自動保存オン',!!db)}
 else queueSave()
}
async function restore(doc,fromFile=false){
 if(doc?.format!=='palette-classic'||doc.version!==1||!validDims(doc.w,doc.h)||!Array.isArray(doc.layers)||!doc.layers.length||doc.layers.length>24||doc.layers.length*doc.w*doc.h>28e6)throw Error('作品ファイルを読み込めません')
 const imgs=[]
 for(const l of doc.layers){
  if(fromFile&&!(typeof l.data==='string'&&l.data.startsWith('data:image/png;base64,iVBORw0KGgo')))throw Error('作品ファイルの形式が違います')
  const img=await (fromFile?imageFrom(l.data):decode(l.data))
  if(img.width!==doc.w||img.height!==doc.h)throw Error('レイヤーのサイズが一致しません')
  imgs.push(img)
 }
 mount(doc.w,doc.h,String(doc.name||'無題').slice(0,48),()=>doc.layers.map((meta,i)=>{
  const l=makeLayer(String(meta.name||'レイヤー').slice(0,64),!!meta.locked)
  l.visible=!!meta.visible;l.opacity=int(meta.opacity,0,100,100)
  if(Array.from($('blend').options).some(o=>o.value===meta.mode))l.mode=meta.mode
  l.ctx.drawImage(imgs[i],0,0)
  if(l.ctx.isContextLost?.())throw Error('レイヤーを読み込めません')
  return l
 }),int(doc.selected,0,doc.layers.length-1,0),fromFile?'file':'restore')
}
function background(){
 const l=makeLayer('背景',true)
 l.ctx.fillStyle='#fff';l.ctx.fillRect(0,0,W,H);return l
}
function blank(w=1440,h=1440,white=true,name='無題',initial=false){
 mount(w,h,name,()=>[...(white?[background()]:[]),makeLayer('レイヤー 1')],white?1:0,initial?'first':'blank');setTool('pen')
}
async function loadExample(first=false){
 try{
  const img=await imageFrom('./moon.webp')
  mount(1440,1440,'星の海',()=>{
   const art=makeLayer('サンプル',true);art.ctx.drawImage(img,93,93,1254,1254)
   return [background(),art,makeLayer('レイヤー 1')]
  },2,first?'first':'example')
  isExample=true
 }catch(err){if(first)blank(1440,1440,true,'無題',true);toast('サンプルを読み込めませんでした')}
}
function confirmReplace(run){
 if(isExample)return run()
 question('作品を切り替えますか？','現在の自動保存は、新しく開いた作品で上書きされます。必要な場合は先に作品ファイルを保存してください。','切り替える',run)
}
function newDialog(){
 if(!editable())return
 modal('新規キャンバス',
 '<label>作品名<input id="newName" type="text" maxlength="48" value="無題"></label>'+
 '<label>サイズ<select id="presetSize"><option>カスタム</option><option selected>1440 × 1440</option><option>1080 × 1080</option><option>1920 × 1080</option><option>1200 × 1800</option><option>2048 × 2048</option><option>512 × 512</option><option>64 × 64</option></select></label>'+
 '<div class="row"><label>幅（px）<input id="newW" type="number" inputmode="numeric" min="1" max="4096" value="1440" required></label><label>高さ（px）<input id="newH" type="number" inputmode="numeric" min="1" max="4096" value="1440" required></label></div>'+
 '<label>背景<select id="paper"><option value="white">白（背景レイヤー）</option><option value="clear">透明</option></select></label>'+
 '<p id="limit">長辺 4096 px、合計 629 万画素まで。</p>'+(isExample?'':'<p>現在の自動保存を上書きします。残したい作品は先に保存してください。</p>'),
 '作成',()=>{
  const w=+$('newW').value,h=+$('newH').value
  if(!validDims(w,h)){$('limit').style.color='var(--error, #b22)';$('limit').textContent='幅と高さを小さくしてください。合計 629 万画素までです。';return false}
  blank(w,h,$('paper').value==='white',$('newName').value.trim()||'無題')
 })
 const {startWidth,startHeight}=S.environment
 $('newW').value=startWidth;$('newH').value=startHeight
 $('presetSize').value=startWidth+' × '+startHeight
 if($('presetSize').selectedIndex<0)$('presetSize').selectedIndex=0
 $('presetSize').onchange=e=>{if(e.target.selectedIndex>0)[$('newW').value,$('newH').value]=e.target.value.split(' × ')}
 $('newW').oninput=$('newH').oninput=()=>{$('presetSize').selectedIndex=0}
}
$('new').onclick=newDialog
function pickFile(asLayer){
 if(!editable())return
 const el=$('openFile');el.value='';el.accept=asLayer?'image/*':''
 el.onchange=async()=>{
  const f=el.files[0];if(!f)return
  const plain=f.name.replace(/\.[^.]*$/,'').slice(0,44)
  async function run(){
   try{
    ready=false
    // Some file providers strip custom extensions or append another suffix.
    const project=!asLayer&&(await f.slice(0,100).text()).trimStart().startsWith('{"format":"palette-classic"')
    if(project||(!asLayer&&/\.(pcl|json)$/i.test(f.name))){
     if(f.size>200e6)throw Error('ファイルが大きすぎます')
     await restore(JSON.parse(await f.text()),true)
    }else{
     if(/svg/i.test(f.type)||/\.svgz?$/i.test(f.name))throw Error('PNGやJPEGなどの画像をお選びください')
     const img=await decode(f)
     if(asLayer){ready=true;addLayer(false,img,plain)}
     else{
      const s=Math.min(1,4096/img.width,4096/img.height,Math.sqrt(6291456/(img.width*img.height)))
      mount(Math.max(1,Math.floor(img.width*s)),Math.max(1,Math.floor(img.height*s)),plain,
       ()=>{const l=makeLayer(plain);l.ctx.drawImage(img,0,0,W,H);return [l,makeLayer('レイヤー 1')]},1,'image')
      if(s<1)toast('大きな画像を縮小して開きました')
     }
    }
   }catch{
    if(latestSaved!==revision)queueSave()
    toast('開けませんでした。画像または作品ファイルを確認してください')
   }
   finally{ready=true}
  }
  if(asLayer)run();else confirmReplace(run)
 }
 el.click()
}
$('import').onclick=()=>pickFile(true)
const outputNames=new Set()
function outputReady(blob,filename,isPicture){
 const address=URL.createObjectURL(blob)
 const file=new File([blob],filename,{type:blob.type})
 let canShare=false
 try{canShare=!!(navigator.share&&navigator.canShare?.({files:[file]}))}catch{}
 modal('書き出しの準備ができました',
  '<div id="readyFile"></div>'+
  (isPicture?'<img id="exportPreview" alt="書き出した画像" class="checkers">':'')+
  '<a id="download" download>'+icon('save')+'ファイルをダウンロード</a>'+
  (canShare?'<button type="button" id="nativeShare">'+icon('share')+'共有・ファイルに保存</button>':'')+
  '<p id="outHint"></p>')
 $('readyFile').textContent=filename+'　'+(blob.size>1048576?(blob.size/1048576).toFixed(1)+' MB':Math.ceil(blob.size/1024)+' KB')
 if(isPicture)$('exportPreview').src=address
 $('download').href=address;$('download').download=filename
 $('download').onclick=()=>{outputNames.add(filename)}
 $('outHint').textContent=isPicture?'iPadでは上の画像を長押しして保存することもできます。':'「ファイル」から「作品・画像を開く」を選ぶと、レイヤーを保ったまま編集できます。'
 if(canShare)$('nativeShare').onclick=async()=>{
  try{await navigator.share({files:[file]});outputNames.add(filename)}
  catch(err){if(err.name!=='AbortError')$('outHint').textContent='共有できませんでした。ダウンロードをお試しください。'}
 }
 dialog.addEventListener('close',()=>setTimeout(()=>URL.revokeObjectURL(address),60000),{once:true})
}
function saveDialog(){
 if(!editable())return
 let options=[['project','layers','レイヤー付き作品（.pcl）','後で開いて編集を続ける'],['png','image','PNG 画像','表示中のレイヤーを合成。透明部分を保持'],['jpg','image','JPEG 画像','透明な部分を白で塗りつぶす']]

 modal('保存・書き出し','<label>ファイル名<input id="fileName" type="text" maxlength="48"></label><div style="height:10px"></div>'+
 options.map(([id,ico,name,detail])=>'<button type="button" class="wide" id="export-'+id+'">'+icon(ico)+'<div>'+name+'<small>'+detail+'</small></div></button>').join('')+
 '<p id="saveInfo">透明な画像にするには、背景レイヤーを非表示にしてください。</p>')
 $('fileName').value=docName
 for(const [id] of options)$('export-'+id).onclick=async()=>{
  const name=($('fileName').value.trim()||'無題').replace(/[\\/:*?"<>|]/g,'_')
  const filename=name+'.'+(id==='project'?'pcl':id)
  if(S.environment.confirmName&&outputNames.has(filename)&&!window.confirm(filename+' はこの画面ですでに書き出しました。同じ名前でもう一度書き出しますか？'))return
  content.querySelectorAll('button').forEach(b=>b.disabled=true)
  $('saveInfo').textContent='書き出しています…'
  try{
   if(id==='project'){
    const text=JSON.stringify(await serialize(true))
    outputReady(new Blob([text],{type:'application/octet-stream'}),name+'.pcl',false)
   }else{
    flatten()
    let c=display
    if(id==='jpg'){
     c=newCanvas();const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H);ctx.drawImage(display,0,0)
    }
    const blob=await pngBlob(c,id==='jpg'?'image/jpeg':'image/png')
    outputReady(blob,name+'.'+id,true)
   }
  }catch(err){
   content.querySelectorAll('button').forEach(b=>b.disabled=false)
   $('saveInfo').textContent=err.name==='AbortError'?'共有をキャンセルしました。':'書き出せませんでした。別の形式をお試しください。'
  }
 }
}
$('save').onclick=saveDialog
applyEnvironment()
;(async function start(){
 status('読み込み中…')
 try{db=await openDb()}catch{}
 if(db){
  try{
   const saved=await loadLast()
   if(saved){await restore(saved);return}
  }catch{
   db=null;toast('前回の作品を復元できず、自動保存を一時停止しました')
  }
 }
 const {startBlank,startWidth,startHeight}=S.environment
 if(startBlank)blank(startWidth,startHeight,true,'無題',true)
 else await loadExample(true)
})()
function observeUpdates(registration){
 // Only signal a fully installed update. Never reload a document being edited.
 const check=()=>syncUpdates(!!registration.waiting&&!!registration.active)
 let watched=null
 function watchInstall(){
  const worker=registration.installing
  check()
  if(!worker||worker===watched)return
  watched=worker
  worker.addEventListener('statechange',()=>{
   check()
   if(worker.state==='activated')toast('オフラインで使えるようになりました')
   if(worker.state==='redundant'&&!registration.active)toast('オフライン用の保存に失敗しました。通信環境を確認して再読み込みしてください')
  })
 }
 registration.addEventListener('updatefound',watchInstall)
 watchInstall()
}
if('serviceWorker' in navigator && location.protocol==='https:'){
 window.addEventListener('load',async()=>{
  try{
   const registration=await navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'})
   observeUpdates(registration)
  }catch{toast('オフラインの準備ができません。通信環境を確認して再読み込みしてください')}
 })
}
