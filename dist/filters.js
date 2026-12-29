'use strict'
// 原寸の画素から毎回作り直す。プレビューを繰り返しても前回の補正は重ねない。
const PixelFilters=(()=>{
 const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16))
 const unit=n=>Math.max(0,Math.min(1,n))
 const gray=(r,g,b)=>Math.round((299*r+587*g+114*b)/1000)
 function toneTable(kind,p){
  const map=new Uint8ClampedArray(256)
  for(let n=0;n<256;n++){
   switch(kind){
    case 'brightness':{
     const gain=(100+p.contrast)/Math.max(.01,100-p.contrast)
     map[n]=(n-127.5)*gain+127.5+255*p.brightness/100
     break
    }
    case 'gamma':map[n]=255*(n/255)**(1/p.gamma);break
    case 'levels':{
     const input=unit((n-p.black)/(p.white-p.black))
     map[n]=p.low+(p.high-p.low)*input**(1/p.gamma)
     break
    }
    case 'negative':map[n]=255-n;break
    case 'poster':map[n]=Math.round(n*(p.steps-1)/255)*255/(p.steps-1);break
   }
  }
  return map
 }
 function hsv(out,i,r,g,b,p){
  const top=Math.max(r,g,b),d=top-Math.min(r,g,b)
  const h=d===0?0:top===r?(g-b)/d:top===g?(b-r)/d+2:(r-g)/d+4
  const hue=(h+p.hue/60+6)%6
  const s=unit((top?d/top:0)+p.saturation/100),v=255*unit(top/255+p.value/100)
  for(let c=0;c<3;c++){
   const k=(hue+5-2*c)%6
   out[i+c]=v*(1-s*Math.max(0,Math.min(k,4-k,1)))
  }
 }

 // 減色は対象全体で共通のパレットを作る。集計用の色は最大32³個に制限する。
 const bin=(r,g,b)=>(r>>3)<<10|(g>>3)<<5|b>>3
 function reduce(src,out,mask,count){
  const bins=new Map(),colors=new Set()
  for(let i=0;i<src.length;i+=4){
   if(!src[i+3]||mask&&!mask[i/4])continue
   const r=src[i],g=src[i+1],b=src[i+2],key=bin(r,g,b)
   if(colors.size<=count)colors.add(r<<16|g<<8|b)
   let entry=bins.get(key)
   if(!entry){entry={sum:[0,0,0],n:0};bins.set(key,entry)}
   entry.sum[0]+=r;entry.sum[1]+=g;entry.sum[2]+=b;entry.n++
  }
  if(colors.size<=count)return
  function group(items){
   const min=[255,255,255],max=[0,0,0],sum=[0,0,0]
   let weight=0
   for(const e of items){
    weight+=e.n
    for(let c=0;c<3;c++){
     const v=e.sum[c]/e.n
     sum[c]+=e.sum[c];min[c]=Math.min(min[c],v);max[c]=Math.max(max[c],v)
    }
   }
   const span=max.map((v,c)=>v-min[c]),range=Math.max(...span)
   return {items,weight,axis:span.indexOf(range),score:range*Math.sqrt(weight),color:sum.map(n=>Math.round(n/weight))}
  }
  const groups=[group([...bins.values()])]
  while(groups.length<count){
   const box=groups.reduce((a,b)=>a.score>b.score?a:b)
   const {items,weight,axis}=box
   if(items.length<2)break
   items.sort((a,b)=>a.sum[axis]/a.n-b.sum[axis]/b.n)
   let split=0,acc=0
   while(split<items.length-1&&acc<weight/2)acc+=items[split++].n
   groups.splice(groups.indexOf(box),1,group(items.slice(0,split)),group(items.slice(split)))
  }
  for(const box of groups)for(const e of box.items)e.color=box.color
  for(let i=0;i<src.length;i+=4){
   if(!src[i+3]||mask&&!mask[i/4])continue
   const color=bins.get(bin(src[i],src[i+1],src[i+2])).color
   out[i]=color[0];out[i+1]=color[1];out[i+2]=color[2]
  }
 }
 function color(kind,p,src,out,mask){
  out.set(src)
  if(kind==='reduce')return reduce(src,out,mask,p.colors)
  const table=toneTable(kind,p)
  const fg=kind==='tint'&&rgb(p.foreground),bg=kind==='tint'&&rgb(p.background)
  for(let i=0;i<src.length;i+=4){
   if(!src[i+3]||mask&&!mask[i/4])continue
   const r=src[i],g=src[i+1],b=src[i+2]
   switch(kind){
    case 'rgb':out[i]=r+p.red;out[i+1]=g+p.green;out[i+2]=b+p.blue;break
    case 'hsv':hsv(out,i,r,g,b,p);break
    case 'gray':out[i]=out[i+1]=out[i+2]=gray(r,g,b);break
    case 'sepia':
     out[i]=.393*r+.769*g+.189*b
     out[i+1]=.349*r+.686*g+.168*b
     out[i+2]=.272*r+.534*g+.131*b
     break
    case 'tint':{
     const t=gray(r,g,b)/255
     for(let c=0;c<3;c++)out[i+c]=fg[c]+(bg[c]-fg[c])*t
     break
    }
    case 'binary':out[i]=out[i+1]=out[i+2]=gray(r,g,b)>=p.threshold?255:0;break
    default:out[i]=table[r];out[i+1]=table[g];out[i+2]=table[b]
   }
  }
 }

 // アルファが0より大きい最寄りの画素までの距離の二乗。縦の走査後、横は放物線の下側包絡線を使う。
 // 太さを変えるたびに画像全体を何度も膨張させず、判定レイヤーごとに一度だけ求める。
 function distances(src,w,h){
  const dist=new Uint32Array(w*h),far=w+h
  let filled=0
  for(let x=0;x<w;x++){
   let d=far
   for(let i=x;i<dist.length;i+=w){
    if(src[i*4+3]){d=0;filled++}else d++
    dist[i]=d*d
   }
   d=far
   for(let i=(h-1)*w+x;i>=0;i-=w){
    d=dist[i]?d+1:0
    dist[i]=Math.min(dist[i],d*d)
   }
  }
  if(!filled||filled===w*h)return {filled,dist}
  const sites=new Int32Array(w),bounds=new Float64Array(w+1),row=new Uint32Array(w)
  for(let start=0;start<dist.length;start+=w){
   row.set(dist.subarray(start,start+w))
   let k=0
   sites[0]=0;bounds[0]=-Infinity;bounds[1]=Infinity
   for(let x=1;x<w;x++){
    let cross
    for(;;){
     const i=sites[k]
     cross=(row[x]+x*x-row[i]-i*i)/(2*(x-i))
     if(cross>bounds[k])break
     k--
    }
    sites[++k]=x;bounds[k]=cross;bounds[k+1]=Infinity
   }
   k=0
   for(let x=0;x<w;x++){
    while(bounds[k+1]<x)k++
    const i=sites[k]
    dist[start+x]=row[i]+(x-i)**2
   }
  }
  return {filled,dist}
 }
 function outline(p,src,out,mask,field){
  out.set(src)
  const {dist,filled}=field
  if(!filled||filled===dist.length)return
  const limit=(p.width+.5)**2,[r,g,b]=rgb(p.color)
  for(let i=0;i<dist.length;i++){
   if(dist[i]>limit||mask&&!mask[i])continue
   const j=i*4
   if(!dist[i]){
    if(p.cut)out.fill(0,j,j+4)
   }else{
    out[j]=r;out[j+1]=g;out[j+2]=b;out[j+3]=255
   }
  }
 }
 return {color,distances,outline}
})()
