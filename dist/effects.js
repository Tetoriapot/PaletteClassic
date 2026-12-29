'use strict'
// Sample the layer before each dab. Reuse InkStroke's dirty tiles for undo and cancellation.
class WetStroke extends FreehandStroke {
 constructor(ctx,s){
  super(ctx,s)
  this.pigment=[this.r,this.g,this.b]
 }
 wetPath(a,b){
  const dx=b.x-a.x,dy=b.y-a.y
  const steps=Math.max(1,Math.ceil(Math.hypot(dx,dy)/Math.max(1,(a.r+b.r)*.22)))
  for(let k=1;k<=steps;k++){
   const t=k/steps,r=a.r+(b.r-a.r)*t,x=a.x+dx*t,y=a.y+dy*t
   const x0=Math.max(0,Math.floor(x-r)),y0=Math.max(0,Math.floor(y-r))
   const x1=Math.min(this.w,Math.ceil(x+r)),y1=Math.min(this.h,Math.ceil(y+r))
   this.dab(x0,y0,x1,y1,r,dx/steps,dy/steps,(a.a+(b.a-a.a)*t)/255,(i,j)=>{
    const d=Math.hypot(i+.5-x,j+.5-y)
    return Math.min(1,(r+(this.s.aa?.5:0)-d)/Math.max(.5,r*.52))
   })
  }
 }
 dab(x0,y0,x1,y1,r,dx,dy,alpha,coverage){
  if(x0>=x1||y0>=y1||alpha<=0)return
  const s=this.s,smudge=s.effect==='smudge',water=s.effect==='watercolor'
  const radius=Math.max(1,Math.round(r*.22))
  const length=Math.hypot(dx,dy)
  if(smudge&&!length)return
  const pull=Math.max(1,Math.min(r,length))
  const ox=length?Math.round(dx/length*pull):0,oy=length?Math.round(dy/length*pull):0
  const pad=smudge?Math.max(Math.abs(ox),Math.abs(oy)):water?0:radius
  const left=Math.max(0,x0-pad),top=Math.max(0,y0-pad)
  const width=Math.min(this.w,x1+pad)-left,height=Math.min(this.h,y1+pad)-top
  const src=this.ctx.getImageData(left,top,width,height).data
  const index=(x,y)=>((y-top)*width+x-left)*4
  const inside=(x,y)=>x>=left&&y>=top&&x<left+width&&y<top+height&&(!s.region||s.region[y*this.w+x])
  const mix=s.mix/100,dilute=s.water/100
  let red=0,green=0,blue=0,total=0
  for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
   if(s.region&&!s.region[y*this.w+x])continue
   const mask=coverage(x,y)
   if(mask<=0)continue
   const i=index(x,y),old=src[i+3]
   let a,rr,gg,bb
   if(water){
    const pickup=old/255*mix*.9
    const paint=alpha*mask*(1-dilute*.88)*255
    const keep=old*(1-paint/255)
    a=paint+keep
    const deposit=paint*(1-pickup),base=keep+paint*pickup
    rr=(this.pigment[0]*deposit+src[i]*base)/a
    gg=(this.pigment[1]*deposit+src[i+1]*base)/a
    bb=(this.pigment[2]*deposit+src[i+2]*base)/a
    const weight=mask*old
    red+=src[i]*weight;green+=src[i+1]*weight;blue+=src[i+2]*weight;total+=weight
   }else{
    const power=alpha*mask*(smudge?s.smudge:s.blur)/100
    let sum=0,rSum=0,gSum=0,bSum=0,count=0
    if(smudge){
     if(!inside(x-ox,y-oy))continue
     const j=index(x-ox,y-oy)
     sum=src[j+3];count=1
     rSum=src[j]*sum;gSum=src[j+1]*sum;bSum=src[j+2]*sum
    }else{
     // Premultiplied samples keep transparent edges from acquiring a dark fringe.
     for(let v=-1;v<=1;v++)for(let u=-1;u<=1;u++){
      const sx=x+u*radius,sy=y+v*radius
      if(!inside(sx,sy))continue
      const j=index(sx,sy),w=(u?1:2)*(v?1:2),k=src[j+3]*w
      count+=w;sum+=k
      rSum+=src[j]*k;gSum+=src[j+1]*k;bSum+=src[j+2]*k
     }
    }
    const keep=old*(1-power),scale=power/count
    a=keep+sum*scale
    rr=a?(src[i]*keep+rSum*scale)/a:0
    gg=a?(src[i+1]*keep+gSum*scale)/a:0
    bb=a?(src[i+2]*keep+bSum*scale)/a:0
   }
   if(Math.round(a)===old&&Math.round(rr)===src[i]&&Math.round(gg)===src[i+1]&&Math.round(bb)===src[i+2])continue
   const tile=this._tile(x>>7,y>>7),tx=x-tile.x,ty=y-tile.y
   const j=(ty*tile.w+tx)*4,dst=tile.image.data
   dst[j]=rr;dst[j+1]=gg;dst[j+2]=bb;dst[j+3]=a
   this.mark(tile,tx,ty)
  }
  if(total>0){
   // Replenish paint as well as picking up color, so a long stroke stays visible.
   const rate=mix*.2,source=[this.r,this.g,this.b],sample=[red,green,blue]
   this.pigment=this.pigment.map((v,k)=>v*(.9-rate)+sample[k]/total*rate+source[k]*.1)
  }
  this.publish()
 }
}
