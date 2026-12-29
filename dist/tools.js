'use strict'
const gradients={pair:'描画色と直前色',rainbow:'虹色',mono:'黒から白',custom:'カスタム'}
const tips={round:'丸',square:'四角',diamond:'ひし形'}
const fonts={sans:'ゴシック',serif:'明朝',round:'丸ゴシック',mono:'等幅'}
const fontFamilies={sans:'"Hiragino Sans","Yu Gothic",sans-serif',serif:'"Hiragino Mincho ProN","Yu Mincho",serif',round:'"Hiragino Maru Gothic ProN","Arial Rounded MT Bold",sans-serif',mono:'"Osaka-Mono","MS Gothic",monospace'}
function readPaint(p={}){
 if(!p||typeof p!=='object')p={}
 const pick=(key,list,def)=>typeof p[key]==='string'&&Object.hasOwn(list,p[key])?p[key]:def
 const number=(key,max,def,min=0)=>Number.isInteger(p[key])&&p[key]>=min&&p[key]<=max?p[key]:def
 const modes={}
 for(const key in tools){
  const value=p.modes?.[key]
  modes[key]=typeof value==='string'&&Object.hasOwn(shapes,value)?value:key==='select'?'solidRect':'free'
 }
 const stops=p.stops
 const valid=Array.isArray(stops)&&stops.length>=2&&stops.length<=8&&stops.every((s,i)=>
  Array.isArray(s)&&Number.isInteger(s[0])&&s[0]>=0&&s[0]<=100&&(!i||stops[i-1][0]<s[0])&&
  typeof s[1]==='string'&&/^#[\da-f]{6}$/i.test(s[1]))
 return {modes,tip:pick('tip',tips,'round'),water:number('water',100,48),mix:number('mix',100,60),
  blur:number('blur',100,70),smudge:number('smudge',100,80),gradient:pick('gradient',gradients,'pair'),
  radial:p.radial===true,reverse:p.reverse===true,reference:p.reference===true,erase:p.erase===true,
  boundary:p.boundary===true,tolerance:number('tolerance',255,32,1),font:pick('font',fonts,'sans'),
  fontSize:number('fontSize',1024,48,1),bold:p.bold===true,stops:valid?stops:[[0,'#3756bd'],[100,'#ffbf38']]}
}
const paint=S.paint=readPaint(storedPrefs?.paint)
let referenceLayer=null
function brushFor(mode){
 const s=settings(mode==='eraser')
 if(mode==='graphite')Object.assign(s,{tip:paint.tip,aa:false,soft:false})
 if(mode==='eraser'){
  if(S.environment.eraser==='pen')s.soft=false
  if(S.environment.eraser==='brush')s.soft=true
 }
 if(['watercolor','blur','smudge'].includes(mode)){
  Object.assign(s,{effect:mode,water:paint.water,mix:paint.mix,blur:paint.blur,smudge:paint.smudge})
 }
 if(mode==='bucket')Object.assign(s,{erase:paint.erase,boundary:paint.boundary,tolerance:paint.tolerance,
  reference:paint.reference&&(referenceLayer||true)})
 return s
}
function syncTipOptions(){
 const dot=tool==='eraser'&&S.environment.eraser==='dot'
 const hard=tool==='graphite'||dot
 $('aa').disabled=hard;$('aa').checked=!hard&&S.aa
 $('soft').disabled=hard||tool==='eraser'||['watercolor','smudge','blur'].includes(tool)
 $('soft').checked=tool==='eraser'?S.environment.eraser==='brush':!hard&&S.soft
}
function chooseShape(name){
 if(gesture)return
 if(!tools[tool])setTool('pen')
 cancelPath();paint.modes[tool]=name;updateToolPanel();prefs()
}
for(const [key,name] of Object.entries(shapes)){
 const b=document.createElement('button')
 b.title=name;b.id='tool-'+key;b.setAttribute('aria-label',name)
 b.innerHTML=icon(key);b.onclick=()=>chooseShape(key)
 $('shapes').append(b)
}
function toolChoice(key,title,labels){
 const value=key==='eraser'?S.environment.eraser:paint[key]
 return '<label>'+title+'<select id="opt-'+key+'" data-setting="'+key+'">'+
  Object.entries(labels).map(([v,label])=>'<option value="'+v+'"'+(v===value?' selected':'')+'>'+label+'</option>').join('')+'</select></label>'
}
function toolRange(key,title,max=100){
 return '<label>'+title+'<input type="range" min="'+(max===255?1:0)+'" max="'+max+'" value="'+paint[key]+'" id="opt-'+key+'" data-setting="'+key+'"><output></output></label>'
}
function toolCheck(key,title){
 return '<label><input type="checkbox" id="opt-'+key+'" data-setting="'+key+'"'+(paint[key]?' checked':'')+'>'+title+'</label>'
}
function refreshReferences(){
 if(pathDraft&&pathDraft.layer!==active)cancelPath()
 if(!layers.includes(referenceLayer))referenceLayer=null
 const list=$('referenceLayer')
 if(!list)return
 list.replaceChildren(new Option('表示中の全レイヤー','-1'))
 for(let i=layers.length-1;i>=0;i--)list.add(new Option(layers[i].name,String(i)))
 list.value=String(layers.indexOf(referenceLayer))
 list.onchange=()=>{referenceLayer=layers[+list.value]||null;cancelPath()}
}
function updateToolPanel(){
 const panel=$('toolOptions'),kind=paint.modes[tool]
 syncTipOptions()
 for(const key in shapes)setActive($('tool-'+key),key===kind)
 $('shapeName').textContent=shapes[kind]||'ペンに切り替え'
 let html=''
 if(tool==='graphite')html=toolChoice('tip','ペン先',tips)
 if(tool==='watercolor')html=toolRange('water','水の量')+toolRange('mix','混色')
 if(tool==='eraser')html=toolChoice('eraser','消しゴム',eraserModes)
 if(tool==='blur'||tool==='smudge')html=toolRange(tool,'強さ')
 if(tool==='gradient'){
  html=toolChoice('gradient','配色',gradients)+'<button id="editStops" title="グラデーションの色を編集"><span></span>色を編集</button>'+
   '<div class="row">'+toolCheck('radial','円形')+toolCheck('reverse','反転')+'</div>'
 }
 if(tool==='bucket'){
  html=toolCheck('reference','判定元レイヤーを使う')+
   (paint.reference?'<select id="referenceLayer" aria-label="判定元レイヤー"></select>':'')+
   toolCheck('erase','消しゴム')+toolCheck('boundary','境界自動判定')+(paint.boundary?toolRange('tolerance','色の差',255):'')
 }
 if(tool==='text')html='<p>配置する位置を指定して文字を入力します。</p>'
 if(tool==='select'&&kind==='free')html='<p>選択する範囲を囲みます。</p>'
 if(pointShapes.includes(kind))html+='<p>'+(kind==='bezier'?'始点と終点を指定し、制御点を2つまで追加できます。':'点を順に指定して「確定」を押します。')+'</p>'
 panel.innerHTML=html
 if($('editStops')){$('editStops').onclick=gradientDialog;updateGradientStrip()}
 refreshReferences()
 for(const field of panel.querySelectorAll('[data-setting]')){
  const key=field.dataset.setting
  if(field.type==='range'){
   const sync=()=>{fillSlider(field);field.nextElementSibling.textContent=field.value+(field.max==='100'?'%':'')}
   field.oninput=()=>{paint[key]=+field.value;sync();cancelPath()}
   field.onchange=prefs;sync()
  }else field.onchange=()=>{
   cancelPath()
   if(key==='eraser')S.environment.eraser=field.value
   else paint[key]=field.type==='checkbox'?field.checked:field.value
   setTool(tool);prefs()
   const next=$('opt-'+key)
   if(next)next.focus({preventScroll:true})
  }
 }
}
function gradientStops(s=S){
 let stops
 if(paint.gradient==='rainbow')stops=['#ff0000','#ffff00','#00ff00','#00ffff','#0000ff','#ff00ff','#ff0000'].map((c,i)=>[100*i/6,c])
 else if(paint.gradient==='mono')stops=[[0,'#000000'],[100,'#ffffff']]
 else if(paint.gradient==='custom')stops=paint.stops
 else stops=[[0,s.color],[100,s.previous]]
 return paint.reverse?stops.map(([t,c])=>[100-t,c]).reverse():stops
}
function stripStyle(stops){
 return 'linear-gradient(90deg,'+stops.map(([t,c])=>c+' '+t+'%').join(',')+')'
}
function updateGradientStrip(){
 if($('editStops'))$('editStops').firstChild.style.background=stripStyle(gradientStops())
}
function makeGradient(ctx,g){
 const a=g.start,b=g.points[g.shape==='bezier'?1:g.points.length-1]||a
 const distance=Math.hypot(b.x-a.x,b.y-a.y)
 const gradient=paint.radial?ctx.createRadialGradient(a.x,a.y,0,a.x,a.y,distance||1):
  ctx.createLinearGradient(a.x,a.y,distance?b.x:a.x+1,b.y)
 for(const [pos,color] of gradientStops(g.s))gradient.addColorStop(pos/100,color)
 return gradient
}
function previewGradient(g,area){
 const a=g.start,b=g.points[g.shape==='bezier'?1:g.points.length-1]||a
 const gradient=$(paint.radial?'circlePaint':'linePaint'),stops=gradientStops(g.s)
 const attrs=paint.radial?{cx:a.x,cy:a.y,r:Math.hypot(b.x-a.x,b.y-a.y)||1}:{x1:a.x,y1:a.y,x2:b.x,y2:b.y}
 for(const [key,value] of Object.entries(attrs))gradient.setAttribute(key,value)
 if(gradient.dataset.colors!==JSON.stringify(stops)){
  gradient.replaceChildren()
  for(const [offset,color] of stops){
   const node=document.createElementNS('http://www.w3.org/2000/svg','stop')
   node.setAttribute('offset',offset+'%');node.setAttribute('stop-color',color);gradient.append(node)
  }
  gradient.dataset.colors=JSON.stringify(stops)
 }
 const preview=$('shapeBody'),fill=g.shape==='free'||area.fill
 const paintUrl='url(#'+gradient.id+')'
 if(g.shape==='free')preview.setAttribute('d','M0 0H'+W+'V'+H+'H0Z')
 preview.style.fill=fill?paintUrl:'none'
 preview.style.stroke=fill?'none':paintUrl
 preview.style.opacity=g.s.density/255
 if(region)preview.setAttribute('mask','url(#selectedPaint)')
}
function gradientDialog(){
 const draft=paint.stops.map(s=>s.slice())
 modal('グラデーションの色','<div id="stopPreview"></div><div id="stopRows"></div><button type="button" id="addStop">＋ 色を追加</button><p id="stopHelp">色と位置を2〜8か所指定できます。</p>','適用',()=>{
  const stops=ordered()
  if(stops.some(([t],i)=>i&&t===stops[i-1][0])){
   $('stopHelp').textContent='色ごとに異なる位置を指定してください。';return false
  }
  paint.stops=stops;paint.gradient='custom';prefs();updateToolPanel()
 })
 function ordered(){return draft.slice().sort((a,b)=>a[0]-b[0])}
 function refresh(){
  $('stopPreview').style.background=stripStyle(ordered())
  $('addStop').disabled=draft.length>=8
 }
 function draw(){
  $('stopRows').replaceChildren()
  draft.forEach((stop,i)=>{
   const row=document.createElement('div');row.className='row'
   row.innerHTML='<input type="color" aria-label="色'+(i+1)+'"><input type="number" inputmode="numeric" min="0" max="100" required aria-label="位置'+(i+1)+'">%<button title="色を削除" type="button">'+icon('trash')+'</button>'
   const [color,pos,remove]=row.children
   color.value=stop[1];pos.value=stop[0]
   color.oninput=()=>{stop[1]=color.value;refresh()}
   pos.oninput=()=>{stop[0]=+pos.value;refresh()}
   remove.disabled=draft.length<=2
   remove.onclick=()=>{draft.splice(i,1);draw()}
   $('stopRows').append(row)
  })
  refresh()
 }
 $('addStop').onclick=()=>{
  const positions=[0,...ordered().map(x=>x[0]),100]
  let t=0,max=-1
  for(let i=1;i<positions.length;i++){
   const d=positions[i]-positions[i-1]
   if(d>max){max=d;t=Math.round(positions[i-1]+d/2)}
  }
  draft.push([t,S.color]);draft.sort((a,b)=>a[0]-b[0]);draw()
 }
 draw()
}
function textDialog(g){
 modal('テキストを配置','<label>文字<textarea id="textValue" required maxlength="2000" rows="3" placeholder="入力または貼り付け"></textarea></label>'+
  '<div class="row"><label>フォント<select id="textFont"></select></label><label>サイズ（px）<input type="number" inputmode="numeric" id="textSize" min="1" max="1024" required></label></div>'+
  '<label class="envCheck"><input id="textBold" type="checkbox">太字</label><div id="textSample"></div>'+
  '<p id="textHelp">選択中のレイヤーに画像として描き込みます。</p>','配置',()=>{
   const text=$('textValue').value
   if(!text.trim()){$('textHelp').textContent='文字を入力してください。';return false}
   paint.font=$('textFont').value;paint.fontSize=+$('textSize').value;paint.bold=$('textBold').checked
   g.text=text;prefs();commitGeometry(g)
  })
 for(const [key,name] of Object.entries(fonts))$('textFont').add(new Option(name,key))
 $('textFont').value=paint.font;$('textSize').value=paint.fontSize;$('textBold').checked=paint.bold
 function sample(){
  const preview=$('textSample')
  preview.textContent=$('textValue').value||'文字の見本'
  preview.style.color=g.s.color
  preview.style.fontFamily=fontFamilies[$('textFont').value]
  preview.style.fontWeight=$('textBold').checked?'bold':'normal'
  preview.style.fontSize=clamp(+$('textSize').value,10,72)+'px'
 }
 for(const id of ['textValue','textFont','textSize','textBold'])$(id).oninput=sample
 sample();$('textValue').focus()
}
function paintText(ctx,g,paths,outline,fill){
 const size=paint.fontSize
 ctx.font=(paint.bold?'bold ':'')+size+'px '+fontFamilies[paint.font]
 const lines=g.text.split('\n'),a=g.start,b=g.points.at(-1)
 if(g.shape==='free'||fill){
  ctx.textBaseline='top'
  if(fill){
   ctx.clip(outline)
   ctx.textAlign='center'
   const inset=g.shape==='solidCircle'?.7:1
   const w=Math.max(...lines.map(line=>ctx.measureText(line).width),1),h=size*1.2*lines.length
   const k=Math.min(1,inset*Math.abs(b.x-a.x)/w,inset*Math.abs(b.y-a.y)/h)
   ctx.translate((a.x+b.x)/2,(a.y+b.y)/2);ctx.scale(k,k);ctx.translate(0,-h/2)
  }else ctx.translate(a.x,a.y)
  lines.forEach((line,i)=>ctx.fillText(line,0,i*size*1.2))
  return
 }
 ctx.textAlign='center';ctx.textBaseline='middle'
 const chars=Array.from(lines.join(' ')),widths=chars.map(ch=>ctx.measureText(ch).width)
 for(const path of paths){
  const lengths=path.slice(1).map((p,i)=>Math.hypot(p.x-path[i].x,p.y-path[i].y))
  const length=lengths.reduce((a,b)=>a+b,0)
  if(!length)continue
  const k=Math.min(1,length/Math.max(1,widths.reduce((a,b)=>a+b,0)))
  let i=0,offset=0
  for(const [j,ch] of chars.entries()){
   const half=widths[j]*k/2
   offset+=half
   while(i<lengths.length-1&&offset>lengths[i])offset-=lengths[i++]
   const p=path[i],q=path[i+1],t=offset/(lengths[i]||1)
   ctx.save();ctx.translate(p.x+(q.x-p.x)*t,p.y+(q.y-p.y)*t)
   ctx.rotate(Math.atan2(q.y-p.y,q.x-p.x));ctx.scale(k,k);ctx.fillText(ch,0,0);ctx.restore()
   offset+=half
  }
 }
}
updateToolPanel()
