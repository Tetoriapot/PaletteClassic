function extendBounds(area,l,t,r,b) {
  if (!area) return {l,t,r,b};
  area.l=Math.min(area.l,l); area.t=Math.min(area.t,t);
  area.r=Math.max(area.r,r); area.b=Math.max(area.b,b);
  return area;
}

// Layer pixels are in document coordinates. A new stroke owns the layer until finish().
class InkStroke {
  constructor(ctx, settings) {
    this.ctx = ctx;
    this.s = { minSize:.1, maxSize:1, minDensity:0, maxDensity:1, curve:1, aa:true, ...settings };
    const rgb = parseInt(this.s.color.slice(1), 16);
    this.r = rgb >> 16; this.g = (rgb >> 8) & 255; this.b = rgb & 255;
    this.w = ctx.canvas.width; this.h = ctx.canvas.height;
    this.tileSize = 128;
    this.offsetX = this.offsetY = 0;
    this.cols = Math.ceil(this.w/this.tileSize);
    this.tiles = new Map(); this.pending = [];
    this.prev = null;
  }

  point(x, y, p=1) {
    if (!this.ctx || !Number.isFinite(x) || !Number.isFinite(y)) return;
    const s = this.s;
    p = Math.pow(Math.max(0, Math.min(1, Number.isFinite(p) ? p : 1)), s.curve);
    let d = s.size * (s.pressureSize ? s.minSize + p*(s.maxSize-s.minSize) : 1);
    let a = s.density * (s.pressureDensity ? s.minDensity + p*(s.maxDensity-s.minDensity) : 1);
    if (s.aa) {
      if (d < 1) { a *= d; d = 1; }
    } else {
      if (d <= 0) a = 0;
      d = Math.max(1, Math.round(d));
      x = d%2 ? Math.floor(x)+.5 : Math.round(x);
      y = d%2 ? Math.floor(y)+.5 : Math.round(y);
    }
    const to = {x,y,r:d/2,a:Math.round(a)};
    const from = this.prev || to;
    this.prev = to;
    if (!from.a && !to.a) return;
    if (Math.max(from.x+from.r, x+to.r)<0 || Math.max(from.y+from.r, y+to.r)<0 ||
        Math.min(from.x-from.r, x-to.r)>this.w || Math.min(from.y-from.r, y-to.r)>this.h) return;
    if (this.wetPath) {
      this.wetPath(from,to);
    } else if (!s.aa && from.r === .5 && to.r === .5) {
      // One output pixel per step on the major axis, including both ends.
      const dx = x-from.x, dy = y-from.y, n = Math.max(Math.abs(dx),Math.abs(dy));
      for (let i=0; i<=n; i++) {
        const t = n ? i/n : 1;
        const px = Math.floor(from.x+dx*t), py = Math.floor(from.y+dy*t);
        if (px>=0 && py>=0 && px<this.w && py<this.h) {
          this._ink(this._tile(this._col(px),this._row(py)),px,py,Math.round(from.a+(to.a-from.a)*t));
        }
      }
    } else {
      // Split long diagonals so we do not read the untouched corners of the page.
      const dx = x-from.x, dy = y-from.y;
      const n = Math.max(1, Math.ceil(Math.min(Math.abs(dx),Math.abs(dy))/Math.max(48,from.r,to.r)));
      let start = from;
      for (let i=1; i<=n; i++) {
        const t = i/n;
        const end = i===n ? to : {x:from.x+dx*t, y:from.y+dy*t,
          r:from.r+(to.r-from.r)*t, a:Math.round(from.a+(to.a-from.a)*t)};
        this._segment(start,end);
        start = end;
      }
    }
    this.publish();
  }

  publish() {
    for (const tile of this.pending) {
      this.ctx.putImageData(tile.image, tile.x, tile.y, tile.l, tile.t, tile.r-tile.l, tile.b-tile.t);
      this.dirty=extendBounds(this.dirty,tile.x+tile.l,tile.y+tile.t,tile.x+tile.r,tile.y+tile.b);
      tile.r = tile.b = 0; tile.l = tile.t = this.tileSize;
    }
    this.pending.length = 0;
  }

  _col(x) { return Math.floor((x+this.offsetX)/this.tileSize); }
  _row(y) { return Math.floor((y+this.offsetY)/this.tileSize); }

  _tile(i,j) {
    const id = j*this.cols+i;
    let tile = this.tiles.get(id);
    if (!tile) {
      const size=this.tileSize, left=i*size-this.offsetX, top=j*size-this.offsetY;
      const x=Math.max(0,left), y=Math.max(0,top);
      const w=Math.min(left+size,this.w)-x, h=Math.min(top+size,this.h)-y;
      const image = this.ctx.getImageData(x,y,w,h);
      tile = {x,y,w,image, original:image.data.slice(), mask:new Uint8Array(w*h),
              l:size,t:size,r:0,b:0};
      this.tiles.set(id,tile);
    }
    return tile;
  }

  // Sweep disks along a line with linearly varying radius and density.
  _segment(f,e) {
    const aa = this.s.aa, pad = aa ? .5 : 0;
    const left = Math.max(0,Math.floor(Math.min(f.x-f.r,e.x-e.r)-pad));
    const top = Math.max(0,Math.floor(Math.min(f.y-f.r,e.y-e.r)-pad));
    const right = Math.min(this.w,Math.ceil(Math.max(f.x+f.r,e.x+e.r)+pad));
    const bottom = Math.min(this.h,Math.ceil(Math.max(f.y+f.r,e.y+e.r)+pad));
    if (left>=right || top>=bottom) return;
    const dx=e.x-f.x, dy=e.y-f.y, dr=e.r-f.r, da=e.a-f.a;
    const len2=dx*dx+dy*dy, inv=len2 ? 1/len2 : 0;
    const k = len2>dr*dr ? dr/Math.sqrt(len2-dr*dr) : 0;
    const peak = Math.max(f.a,e.a);
    const tip=this.s.tip,diamond=tip==='diamond',flat=diamond||tip==='square';
    const u=diamond?dx+dy:dx,v=diamond?dx-dy:dy;
    const span=Math.abs(u)+Math.abs(v);
    const first=this._col(left), last=this._col(right-1), bottomRow=this._row(bottom-1);
    for (let j=this._row(top); j<=bottomRow; j++) for (let i=first; i<=last; i++) {
      const tile = this._tile(i,j);
      const x0=Math.max(left,tile.x), x1=Math.min(right,tile.x+tile.w);
      const y0=Math.max(top,tile.y), y1=Math.min(bottom,tile.y+tile.image.height);
      for (let y=y0; y<y1; y++) {
        const py=y+.5-f.y;
        let idx=(y-tile.y)*tile.w+x0-tile.x;
        for (let x=x0; x<x1; x++,idx++) {
          if (tile.mask[idx]>=peak) continue;
          const px=x+.5-f.x;
          if(flat){
            // A diamond is an axis-aligned square in (x+y,x-y) coordinates.
            const a=diamond?px+py:px,b=diamond?px-py:py;
            const t=span?Math.min(1,Math.max(0,(a*Math.sign(u)+b*Math.sign(v))/span)):1;
            if(Math.max(Math.abs(a-t*u),Math.abs(b-t*v))<=f.r+t*dr)
              this._ink(tile,x,y,Math.round(f.a+t*da));
            continue;
          }
          // Maximize radius minus distance. For a disk containing the other, use its center.
          const t = len2<=dr*dr ? (dr>=0 ? 1 : 0)
            : Math.max(0,Math.min(1,(px*dx+py*dy+(k ? k*Math.abs(px*dy-py*dx) : 0))*inv));
          const rx=px-t*dx, ry=py-t*dy, dist2=rx*rx+ry*ry, r=f.r+t*dr;
          if (dist2 > (r+pad)*(r+pad)) continue;
          let alpha = f.a+t*da;
          if (aa && dist2>(r-pad)*(r-pad)) alpha *= r+pad-Math.sqrt(dist2);
          if (this.s.soft) alpha *= Math.min(1, (r+pad-Math.sqrt(dist2))/Math.max(1,r*.7));
          // Rising pressure must leave a complete imprint at the last sample.
          if (da>0 && t<1) {
            const ex=px-dx, ey=py-dy, ed2=ex*ex+ey*ey;
            if (ed2<=(e.r+pad)*(e.r+pad)) {
              const edge=e.r+pad-Math.sqrt(ed2);
              let endAlpha=aa ? e.a*Math.min(1,edge) : e.a;
              if (this.s.soft) endAlpha *= Math.min(1,edge/Math.max(1,e.r*.7));
              alpha=Math.max(alpha,endAlpha);
            }
          }
          this._ink(tile,x,y,Math.round(alpha));
        }
      }
    }
  }

  mark(tile,x,y) {
    tile.changed=true;
    if (!tile.r) this.pending.push(tile);
    tile.l=Math.min(tile.l,x); tile.t=Math.min(tile.t,y);
    tile.r=Math.max(tile.r,x+1); tile.b=Math.max(tile.b,y+1);
  }

  _ink(tile,x,y,alpha) {
    if(this.s.region&&!this.s.region[y*this.w+x])return;
    x -= tile.x; y -= tile.y;
    const index=y*tile.w+x;
    if (alpha<=tile.mask[index]) return;
    tile.mask[index]=alpha;
    this.mark(tile,x,y);
    // Always composite over the original pixel, even on a self-intersection.
    const j=index*4, dst=tile.image.data, src=tile.original;
    const old=src[j+3]*(1-alpha/255);
    if (this.s.eraser) {
      dst[j+3]=old;
      if (!dst[j+3]) dst[j]=dst[j+1]=dst[j+2]=0;
    } else {
      const sum=alpha+old;
      dst[j]=(alpha*this.r+old*src[j])/sum;
      dst[j+1]=(alpha*this.g+old*src[j+1])/sum;
      dst[j+2]=(alpha*this.b+old*src[j+2])/sum;
      dst[j+3]=sum;
    }
  }

  finish() {
    this.tiles.clear();
    this.pending.length=0;
    this.ctx=null;
  }
}

// Keep position smoothing separate from pressure response and geometric tools.
class FreehandStroke extends InkStroke {
  point(x,y,p=1) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    // 細い線では始点をタイルの中央に置き、短い線が境界をまたぐのを防ぐ。
    // 線を引いている間は同じ区切りを使い、履歴の元画素を重複させない。
    if (!this.prev && !this.wetPath && this.s.size<=32) {
      this.tileSize=64;
      this.offsetX=(32-Math.floor(x))&63;
      this.offsetY=(32-Math.floor(y))&63;
      this.cols=Math.ceil((this.w+this.offsetX)/this.tileSize);
    }
    if (!this.s.correction && !this.s.smooth) return super.point(x,y,p);
    this.last={x,y,p};
    const prev=this.filtered;
    if (!prev) {
      this.filtered=this.mid=this.last;
      return super.point(x,y,p);
    }
    const weight=1/(1+(this.s.correction||0)*.25);
    const next=this.filtered={x:prev.x+(x-prev.x)*weight,y:prev.y+(y-prev.y)*weight,p};
    if (!this.s.smooth) return super.point(next.x,next.y,p);
    this.bend(prev,{x:(prev.x+next.x)/2,y:(prev.y+next.y)/2,p:(prev.p+p)/2});
  }

  bend(b,c) {
    const a=this.mid;
    // Subdivide curved sections only. InkStroke already joins distant points.
    const deviation=Math.hypot(a.x-2*b.x+c.x,a.y-2*b.y+c.y);
    const n=Math.min(24,Math.max(1,Math.ceil(Math.sqrt(deviation))));
    for (let i=1;i<=n;i++) {
      const t=i/n,u=1-t;
      super.point(u*u*a.x+2*u*t*b.x+t*t*c.x,u*u*a.y+2*u*t*b.y+t*t*c.y,
        u*u*a.p+2*u*t*b.p+t*t*c.p);
    }
    this.mid=c;
  }

  // Include the final point in the same undo operation. Never flush a canceled stroke.
  flush() {
    if (!this.last) return;
    if (this.s.smooth) this.bend(this.filtered,this.last);
    else super.point(this.last.x,this.last.y,this.last.p);
    this.last=null;
  }
}
