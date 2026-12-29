;(() => {
  'use strict';
  const host = $('floaters');
  const clamp = (v,lo,hi) => Math.max(lo,Math.min(v,hi));
  const button = (key, symbol, label) =>
    '<button type="button" data-v="'+key+'" aria-label="'+label+'" title="'+label+'">'+(symbol ? icon(symbol) : '')+'</button>';
  const raise = el => {
    for (const panel of host.children) panel.style.zIndex = panel === el ? 14 : 13;
  };
  function viewer(reference) {
    const trigger = $(reference ? 'refBtn' : 'prevBtn');
    const title = reference ? 'イメージビュー' : 'プレビュー';
    const panel = document.createElement('div');
    panel.id = reference ? 'imageViewer' : 'liveViewer';
    panel.className = 'pcv';
    panel.hidden = true;
    panel.setAttribute('role','region');
    panel.setAttribute('aria-label',title);
    trigger.setAttribute('aria-expanded','false');
    trigger.setAttribute('aria-controls',panel.id);
    panel.innerHTML =
      '<div class="pcv-head"><div class="pcv-title">'+icon(reference?'image':'preview')+title+'</div>'+
      (reference ? button('open','open','資料画像を開く') : '') + button('close','x',title+'を閉じる')+'</div>'+
      '<div class="pcv-stage"><div class="pcv-bg checkers"></div><canvas></canvas>'+
      (reference ? '<button type="button" class="pcv-load">'+icon('image')+'資料画像を開く</button><input type="file" accept="image/*" hidden>' : '')+
      '</div><div class="pcv-foot">'+button('out','minus','縮小')+button('scale','','原寸で表示')+
      button('in','plus','拡大')+button('fit','fit','全体を表示')+
      button('flip','flip','左右反転')+button('sample','dropper','画像から色を取る')+
      '</div><div class="pcv-grip" title="サイズ変更"></div>';
    host.appendChild(panel);
    const query = s => panel.querySelector(s);
    const btn = id => query('[data-v="'+id+'"]');
    const stage = query('.pcv-stage'), bg = query('.pcv-bg'), canvas = query('canvas');
    const ctx = canvas.getContext('2d');
    const pick = document.createElement('canvas');
    pick.width = pick.height = 1;
    const sampler = pick.getContext('2d',{willReadFrequently:true});
    const scaleText = btn('scale');
    scaleText.className = 'pcv-scale';
    let source = reference ? null : $('display');
    let bounds, adjusted=false, viewWidth, viewHeight, sourceWidth=0, sourceHeight=0;
    let scale = 1, fitScale = 1, dx=0, dy=0, follow=true, flip=false, sampling=false;
    let request=0, last=0;
    const pointers = new Map();
    const toggle = (el,on) => {
      el.setAttribute('aria-pressed',String(on));
      el.classList.toggle('active',on);
    };
    function sampleMode(on) {
      sampling = on;
      toggle(btn('sample'),on);
      stage.classList.toggle('pcv-sampling',on);
    }
    function setSource(image) {
      source = image;
      stage.classList.toggle('pcv-empty',!image);
      if (reference) query('.pcv-load').hidden = !!image;
      canvas.hidden = bg.hidden = !image;
      for (const el of panel.querySelectorAll('.pcv-foot button')) el.disabled = !image;
      sourceWidth = sourceHeight = 0;
      if (!image) scaleText.textContent = '—';
      flip=false;
      toggle(btn('flip'),false);
      sampleMode(false);
      follow=true;
      refresh();
    }
    const limitScale = value => clamp(value,Math.min(.05,fitScale*.5),Math.max(48,fitScale));
    function render() {
      if (panel.hidden || !source || !source.width || !source.height) return;
      const W=stage.clientWidth, H=stage.clientHeight;
      if (!W || !H) return;
      const ratio=Math.min(window.devicePixelRatio || 1,2);
      const ww=Math.round(W*ratio), hh=Math.round(H*ratio);
      if (canvas.width!==ww) canvas.width=ww;
      if (canvas.height!==hh) canvas.height=hh;
      if (source.width!==sourceWidth || source.height!==sourceHeight) follow=true;
      viewWidth=W; viewHeight=H;
      sourceWidth=source.width; sourceHeight=source.height;
      fitScale=Math.min((W-12)/sourceWidth,(H-12)/sourceHeight);
      if (follow) {scale=fitScale;dx=dy=0}
      scale=limitScale(scale);
      const w=scale*sourceWidth, h=scale*sourceHeight;
      const edgeX=(W+w)/2-Math.min(24,w/2),edgeY=(H+h)/2-Math.min(24,h/2);
      dx=clamp(dx,-edgeX,edgeX); dy=clamp(dy,-edgeY,edgeY);
      const cx=W/2+dx, cy=H/2+dy;
      const rect=[cx-w/2,cy-h/2,w,h].map(n=>n.toFixed(3)+'px');
      if (bg.dataset.rect!==rect.join()) {
        bg.dataset.rect=rect.join();
        [bg.style.left,bg.style.top,bg.style.width,bg.style.height]=rect;
      }
      ctx.setTransform(ww/W,0,0,hh/H,0,0);
      ctx.clearRect(0,0,W,H);
      ctx.translate(cx,cy);
      ctx.scale(flip ? -1 : 1,1);
      ctx.imageSmoothingEnabled = scale<2;
      ctx.drawImage(source,-w/2,-h/2,w,h);
      const label=(scale*100).toFixed(scale<.1?1:0)+'%';
      if (scaleText.textContent!==label) scaleText.textContent=label;
    }
    // The displayed document already contains the layer composite.
    // Redraw only on demand and cap the live copy while the pen is moving.
    function refresh() {
      if (!request && !panel.hidden && source) {
        request=requestAnimationFrame(function tick(t) {
          if (!panel.hidden && t-last<31) {request=requestAnimationFrame(tick);return}
          request=0; last=t; render();
        });
      }
    }
    function zoom(target,fromX=0,fromY=0,toX=fromX,toY=fromY) {
      follow=false;
      const next=limitScale(target);
      dx=toX-(fromX-dx)*next/scale;
      dy=toY-(fromY-dy)*next/scale;
      scale=next;
      refresh();
    }
    function arrange(moveOnly=false) {
      if (panel.hidden) return;
      const area=$('studio').getBoundingClientRect();
      const W=area.width, H=W<=916 ? $('status').getBoundingClientRect().top : area.bottom;
      const ceiling=W<=1140 ? $('workspaceHead') : $('top');
      const top=Math.max(6,Math.ceil(ceiling.getBoundingClientRect().bottom)+6);
      const maxW=W-12,maxH=Math.max(124,H-top-6);
      if (!adjusted) {
        const dock=$(reference?'left':'right').getBoundingClientRect();
        const w=clamp(dock.width-12,248,302);
        const stack=W<2*w+18;
        const h=clamp(w+68,206,Math.min(410,stack?(maxH-6)/2:H*.52));
        bounds={x:reference?area.left+6:area.right-w-6,y:stack&&!reference?H-h-6:top,w,h};
      }
      const w=clamp(bounds.w,Math.min(242,maxW),maxW);
      const h=clamp(bounds.h,Math.min(206,maxH),maxH);
      const x=clamp(bounds.x,area.left+6,area.right-w-6),y=clamp(bounds.y,top,H-h-6);
      bounds={x,y,w,h};
      Object.assign(panel.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'});
      if (moveOnly!==true) render();
    }
    function open(on) {
      panel.hidden=!on;
      trigger.setAttribute('aria-expanded',String(on));
      toggle(trigger,on);
      pointers.clear();
      if (on) {raise(panel);arrange()}
      else sampleMode(false);
    }
    panel.addEventListener('pointerdown',()=>raise(panel),true);
    panel.addEventListener('focusin',()=>raise(panel));
    trigger.addEventListener('click',()=>open(panel.hidden));
    btn('close').onclick=()=>open(false);
    btn('out').onclick=()=>zoom(scale/1.4);
    btn('in').onclick=()=>zoom(scale*1.4);
    scaleText.onclick=()=>{dx=dy=0;zoom(1)};
    btn('fit').onclick=()=>{follow=true;render()};
    btn('flip').onclick=()=>{
      flip=!flip;dx=-dx;toggle(btn('flip'),flip);render();
    };
    btn('sample').onclick=()=>sampleMode(!sampling);
    for (const handle of [query('.pcv-head'),query('.pcv-grip')]) {
      const resize=handle.classList.contains('pcv-grip');
      let start;
      handle.onpointerdown=e=>{
        if (start || e.target.closest('button') || e.button!==0) return;
        e.preventDefault();
        handle.setPointerCapture(e.pointerId);
        start={id:e.pointerId,x:e.clientX,y:e.clientY,rect:{...bounds}};
      };
      handle.onpointermove=e=>{
        if (e.pointerId!==start?.id) return;
        const x=e.clientX-start.x,y=e.clientY-start.y,b=start.rect;
        adjusted=true;
        if (resize) {
          const area=$('studio').getBoundingClientRect();
          bounds.w=Math.min(b.w+x,area.right-b.x-6);
          bounds.h=Math.min(b.h+y,area.bottom-b.y-6);
        } else {bounds.x=b.x+x;bounds.y=b.y+y}
        arrange(!resize);
      };
      handle.onlostpointercapture=e=>{if (start?.id===e.pointerId) start=null};
    }
    function point(e) {
      const r=stage.getBoundingClientRect();
      return {x:e.clientX-r.left-viewWidth/2,y:e.clientY-r.top-viewHeight/2};
    }
    function gesture() {
      const [a,b] = pointers.values();
      if (!b) return {x:a.x,y:a.y,d:1};
      return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
    }
    function sample(p) {
      const x=Math.floor((p.x-dx)/scale*(flip?-1:1)+sourceWidth/2);
      const y=Math.floor((p.y-dy)/scale+sourceHeight/2);
      if (x<0 || x>=sourceWidth || y<0 || y>=sourceHeight) return;
      sampler.clearRect(0,0,1,1);
      sampler.drawImage(source,x,y,1,1,0,0,1,1);
      const [r,g,b,a]=sampler.getImageData(0,0,1,1).data;
      if (!a) {if (transparentPick()) sampleMode(false);return}
      setColor('#'+[r,g,b].map(v=>v.toString(16).padStart(2,'0')).join(''));
      sampleMode(false);
    }
    stage.onpointerdown=e=>{
      if (!source || pointers.size>=2 || e.button!==0) return;
      e.preventDefault();
      const p=point(e);
      if (sampling) {sample(p);return}
      stage.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId,p);
    };
    stage.onpointermove=e=>{
      if (!pointers.has(e.pointerId)) return;
      const a=gesture();
      pointers.set(e.pointerId,point(e));
      const b=gesture();
      zoom(scale*b.d/a.d,a.x,a.y,b.x,b.y);
    };
    stage.onpointerup=stage.onpointercancel=stage.onlostpointercapture=e=>pointers.delete(e.pointerId);
    stage.addEventListener('wheel',e=>{
      if (!source) return;
      e.preventDefault();
      const p=point(e);
      zoom(scale*Math.exp(clamp(-e.deltaY/420,-.7,.7)),p.x,p.y);
    },{passive:false});
    if (reference) {
      const input=query('input');
      let token=0;
      async function load(file) {
        if (!file) return;
        if (/svg/i.test(file.type) || /\.svgz?$/i.test(file.name)) {
          toast('PNGやJPEGなどの画像を選んでください');return;
        }
        const id=++token, url=URL.createObjectURL(file);
        try {
          const image=new Image();
          image.src=url;
          await image.decode();
          if (id!==token) return;
          if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth*image.naturalHeight>50000000) {
            toast('もう少し小さい画像を選んでください');return;
          }
          setSource(image);
          render();
        } catch {if (id===token) toast('画像を開けませんでした')}
        finally {URL.revokeObjectURL(url)}
      }
      btn('open').onclick=query('.pcv-load').onclick=()=>{input.value='';input.click()};
      input.onchange=()=>load(input.files[0]);
      stage.ondragover=e=>{e.preventDefault();e.stopPropagation();stage.classList.add('pcv-over')};
      stage.ondragleave=()=>stage.classList.remove('pcv-over');
      stage.ondrop=e=>{
        e.preventDefault();e.stopPropagation();stage.classList.remove('pcv-over');load(e.dataTransfer.files[0]);
      };
    }
    window.addEventListener('resize',arrange);
    setSource(source);
    return refresh;
  }
  viewer(true);
  window.refreshPreview=viewer(false);
})();
