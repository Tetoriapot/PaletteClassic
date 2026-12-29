'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { runInNewContext } = require('node:vm')

// ブラウザ用の同じクラスを使い、Canvas の画素入出力のみ代替する。
const file = join(__dirname, '..', 'dist', 'brush.js')
const InkStroke = runInNewContext(readFileSync(file, 'utf8') + '\nInkStroke', {}, { filename: file })
const FreehandStroke = runInNewContext(readFileSync(file, 'utf8') + '\nFreehandStroke', {}, { filename: file })
const WetStroke = runInNewContext(readFileSync(file,'utf8')+'\n'+readFileSync(join(__dirname,'../dist/effects.js'),'utf8')+'\nWetStroke')

function surface(width = 32, height = 32) {
  const pixels = new Uint8ClampedArray(width * height * 4)
  const start = (x, y) => (y * width + x) * 4
  return {
    canvas: { width, height },
    at(x, y) {
      return Array.from(pixels.slice(start(x, y), start(x, y) + 4))
    },
    alpha(x, y) {
      return pixels[start(x, y) + 3]
    },
    alphas() {
      return pixels.filter((v, i) => i % 4 === 3)
    },
    getImageData(x, y, w, h) {
      assert.ok(x >= 0 && y >= 0 && x + w <= width && y + h <= height && w > 0 && h > 0)
      const data = new Uint8ClampedArray(w * h * 4)
      for (let row = 0; row < h; row++) {
        const pos = start(x, y + row)
        data.set(pixels.subarray(pos, pos + w * 4), row * w * 4)
      }
      return { width: w, height: h, data }
    },
    putImageData(image, x, y, left = 0, top = 0, w = image.width, h = image.height) {
      assert.ok(left >= 0 && top >= 0 && left + w <= image.width && top + h <= image.height)
      for (let row = top; row < top + h; row++) {
        const pos = (row * image.width + left) * 4
        pixels.set(image.data.subarray(pos, pos + w * 4), start(x + left, y + row))
      }
    }
  }
}

function draw(ctx, settings, ...points) {
  const stroke = new InkStroke(ctx, { size: 9, color: '#123456', density: 255, aa: false, ...settings })
  for (const p of points) stroke.point(...p)
  stroke.finish()
}

test('1 px の斜線は両端まで途切れず、各列に1画素だけ描く', () => {
  const ctx = surface(263, 71)
  draw(ctx, { size: 1 }, [0, 70], [262, 0])
  let prev = 70
  for (let x = 0; x < 263; x++) {
    const ys = []
    for (let y = 0; y < 71; y++) if (ctx.alpha(x, y)) ys.push(y)
    assert.equal(ys.length, 1)
    assert.ok(Math.abs(ys[0] - prev) <= 1)
    prev = ys[0]
  }
  assert.equal(ctx.alpha(0, 70), 255)
  assert.equal(ctx.alpha(262, 0), 255)
})

test('アンチエイリアスのオン時だけ輪郭に中間の濃度が入る', () => {
  for (const aa of [false, true]) {
    const ctx = surface()
    draw(ctx, { aa, density: 137 }, [16.5, 16.5])
    assert.equal(ctx.alpha(16, 16), 137)
    assert.equal(ctx.alpha(0, 0), 0)
    assert.equal(ctx.alphas().some(a => a > 0 && a < 137), aa)
    assert.ok(ctx.alphas().every(a => a <= 137))
  }
})

test('同じ筆運びの往復では濃度が重ならず、ペンを離してから重ねると濃くなる', () => {
  const ctx = surface()
  draw(ctx, { density: 128 }, [5, 16], [26, 16], [5, 16], [26, 16])
  assert.deepEqual(ctx.at(16, 16), [18, 52, 86, 128])
  draw(ctx, { density: 128 }, [16, 16])
  assert.deepEqual(ctx.at(16, 16), [18, 52, 86, 192])
  draw(ctx, { density: 0 }, [16, 16])
  assert.equal(ctx.alpha(16, 16), 192)
})

test('サイズにだけ筆圧を反映すると線幅が変わり、中心の濃度は一定', () => {
  const ctx = surface()
  const cfg = { size: 10, pressureSize: true, minSize: 0.2 }
  draw(ctx, cfg, [8, 16, 0])
  draw(ctx, cfg, [24, 16, 1])
  assert.equal(ctx.alpha(8, 16), 255)
  assert.equal(ctx.alpha(24, 16), 255)
  assert.equal(ctx.alpha(8, 19), 0)
  assert.equal(ctx.alpha(24, 19), 255)
})

test('濃度の筆圧カーブと下限を反映し、線幅は保持する', () => {
  const cfg = { density: 200, pressureDensity: true, minDensity: 0.2, curve: 2 }
  for (const [p, expected] of [[0, 40], [0.5, 80], [1, 200]]) {
    const ctx = surface()
    draw(ctx, cfg, [16, 16, p])
    assert.equal(ctx.alpha(16, 16), expected)
    assert.equal(ctx.alpha(16, 20), expected)
    assert.equal(ctx.alpha(16, 21), 0)
  }
})

test('太さと濃度の上下限は独立し、カーブ適用後も範囲内に収まる', () => {
  const cfg={size:40,density:200,pressureSize:true,pressureDensity:true,
    minSize:.25,maxSize:.75,minDensity:.2,maxDensity:.8,curve:.5}
  for(const [p,width,alpha] of [[0,10,40],[.25,20,100],[1,30,160]]){
    const ctx=surface(48,48)
    draw(ctx,cfg,[24,24,p])
    assert.equal(ctx.alpha(24,24),alpha)
    assert.equal(Array.from({length:48},(_,y)=>ctx.alpha(24,y)).filter(Boolean).length,width)
  }
  for(const p of [0,1]){
    const ctx=surface(48,48)
    draw(ctx,{...cfg,pressureSize:false,maxDensity:.2},[24,24,p])
    assert.equal(ctx.alpha(24,42),40)
    draw(ctx,{...cfg,pressureDensity:false,maxSize:0,minSize:0},[24,24,p])
    assert.equal(ctx.alpha(24,24),40)
  }
})

test('タイルをまたぐ短い線の更新範囲には始点と終点の両方が入る',()=>{
  const ctx=surface(144,132)
  const ink=new FreehandStroke(ctx,{size:1,color:'#112233',density:255,aa:false})
  ink.point(121,126);ink.point(137,130)
  assert.deepEqual({...ink.dirty},{l:121,t:126,r:138,b:131})
  ink.dirty=null
  ink.point(137,130)
  assert.equal(ink.dirty,null)
  ink.finish()
})

test('細い手描き線は従来のタイルの境界から始めても、小さい範囲を1回だけ読み込む',()=>{
  const ctx=surface(320,320),reads=[]
  const read=ctx.getImageData
  ctx.getImageData=(x,y,w,h)=>{reads.push(w*h);return read(x,y,w,h)}
  for(const x of [0,63,128,191,319]){
    reads.length=0
    const ink=new FreehandStroke(ctx,{size:6,color:'#253658',density:180,aa:true})
    ink.point(x,128);ink.point(x<300?x+22:x-22,131)
    assert.equal(reads.length,1)
    assert.ok(reads[0]<=64*64)
    ink.finish()
  }
})

test('手描きのタイル境界、端数、折り返しで筆圧と色が変わらず、元画素に戻せる',()=>{
  const w=267,h=143
  for(const [x,y] of [[0,0],[127.75,63.1],[266,142]]){
    for(const [size,aa,eraser] of [[1,false,false],[12,true,false],[32,true,true],[48,false,false]]){
      const src=surface(w,h),dst=surface(w,h)
      const cfg={size,aa,eraser,pressureSize:true,minSize:.25,pressureDensity:true,density:209,color:'#4520cc'}
      const points=[[x,y,.4],[264,1,1],[2,142,.6],[134,68,.5],[x,y,.9]]
      for(const c of [src,dst])draw(c,{size:47,density:138},[0,42],[266,102])
      const pixels=c=>c.getImageData(0,0,w,h).data
      const before=pixels(dst)
      draw(src,cfg,...points)
      const ink=new FreehandStroke(dst,cfg)
      for(const point of points)ink.point(...point)
      assert.deepEqual(pixels(dst),pixels(src))
      for(const t of ink.tiles.values()){
        dst.putImageData({data:t.original,width:t.w,height:t.original.length/(t.w*4)},t.x,t.y)
      }
      assert.deepEqual(pixels(dst),before)
      ink.finish()
    }
  }
})

test('消しゴムは濃度に応じて透明化し、完全に消した部分には色を残さない', () => {
  const ctx = surface()
  draw(ctx, {}, [16, 16])
  draw(ctx, { size: 5, density: 100, eraser: true }, [16, 16], [16, 16])
  assert.deepEqual(ctx.at(16, 16), [18, 52, 86, 155])
  draw(ctx, { size: 1, eraser: true }, [16, 16])
  assert.deepEqual(ctx.at(16, 16), [0, 0, 0, 0])
  assert.equal(ctx.alpha(16, 20), 255)
})

test('128 px タイルの四隅と右下の端数タイルをまたいでも点の形が保たれる', () => {
  const ctx = surface(135, 136)
  const ref = surface()
  draw(ctx, { size: 14, aa: true, density: 173 }, [128, 128])
  draw(ref, { size: 14, aa: true, density: 173 }, [16, 16])
  for (let y = 120; y < 136; y++) {
    for (let x = 120; x < 135; x++) {
      assert.deepEqual(ctx.at(x, y), ref.at(x - 112, y - 112))
    }
  }
  assert.equal(ctx.alpha(133, 128), 173)
  assert.ok(ctx.alpha(134, 128) > 0 && ctx.alpha(134, 128) < 173)
})

test('形状/柔は中心濃度を保ち、縁に向かって薄くなる。筆圧が上がった終点も同じ形状', () => {
  const ctx=surface()
  draw(ctx,{size:15,soft:true,aa:true,pressureDensity:true},[4.5,16.5,.1],[23.5,16.5,1])
  assert.equal(ctx.alpha(23,16),255)
  assert.ok(ctx.alpha(23,19)>ctx.alpha(23,22))
  assert.ok(ctx.alpha(23,22)>0)
  assert.equal(ctx.alpha(23,24),0)
  assert.equal(ctx.alpha(23,22),ctx.alpha(29,16))
})

test('補正0は従来の線と一致し、曲線と手ブレ補正はそれぞれ角を丸めて終点まで届く', () => {
  const cfg={size:1,density:255,color:'#123456',aa:false}
  const points=[[2,3],[2,26],[27,26]]
  const reference=surface()
  draw(reference,cfg,...points)
  for(const smooth of [false,true])for(const correction of [0,13,20]){
    const ctx=surface(),ink=new FreehandStroke(ctx,{...cfg,smooth,correction})
    for(const p of points)ink.point(...p)
    ink.flush()
    if(!smooth&&!correction)assert.deepEqual(ctx.alphas(),reference.alphas())
    else assert.equal(ctx.alpha(2,26),0)
    assert.equal(ctx.alpha(2,3),255)
    assert.equal(ctx.alpha(27,26),255)
    assert.equal(ink.tiles.size,1)
    ink.finish()
  }
})

test('9pxの鉛筆は丸・四角・ひし形で輪郭が異なり、中間濃度を作らない',()=>{
  for(const [tip,area] of [['round',69],['square',81],['diamond',41]]){
    const ctx=surface()
    draw(ctx,{tip},[15,15])
    assert.equal(ctx.alphas().filter(Boolean).length,area)
    assert.ok(ctx.alphas().every(a=>a===0||a===255))
  }
})

function wet(ctx,effect,settings,...points){
  const stroke=new WetStroke(ctx,{size:9,color:'#ff0000',density:255,aa:true,water:30,mix:80,
    blur:85,smudge:90,effect,...settings})
  for(const p of points)stroke.point(...p)
  stroke.flush();stroke.finish()
}
test('水の量を増やすと薄くなり、混色を強めた長い線でも描画色が残る',()=>{
  const ctx=surface(160,36)
  wet(ctx,'watercolor',{water:0},[8.5,8.5])
  wet(ctx,'watercolor',{water:85},[22.5,8.5])
  assert.ok(ctx.alpha(8,8)>ctx.alpha(22,8))
  draw(ctx,{color:'#0000ff',size:12},[2,24],[157,24])
  wet(ctx,'watercolor',{mix:85},[5,24],[153,24])
  for(const x of [8,80,130,149]){
    const [red,,blue,a]=ctx.at(x,24)
    assert.ok(red>0&&blue>0);assert.equal(a,255)
  }
})
test('ぼかしは透明境界の色を保ち、指は動かした方向へ色を移す',()=>{
  const ctx=surface(64,32)
  draw(ctx,{size:11,color:'#ff0000'},[16,16])
  wet(ctx,'blur',{size:15},[21,16])
  const [r,,,a]=ctx.at(22,16)
  assert.equal(r,255);assert.ok(a>0&&a<255)
  wet(ctx,'smudge',{size:15},[16,16],[42,16])
  assert.ok(ctx.alpha(32,16)>0);assert.equal(ctx.alpha(7,16),0)
})
test('選択マスクはタイルをまたぐペン、消しゴム、水彩、ぼかし、指に共通',()=>{
  const ctx=surface(160,32),region=new Uint8Array(160*32)
  for(let y=0;y<32;y++)region.fill(255,160*y+125,160*y+132)
  draw(ctx,{region},[110,16],[145,16])
  assert.equal(ctx.alpha(124,16),0);assert.equal(ctx.alpha(130,16),255)
  draw(ctx,{region,eraser:true},[100,16],[150,16])
  assert.ok(ctx.alphas().every(a=>!a))
  for(const effect of ['watercolor','blur','smudge'])wet(ctx,effect,{region},[115,16],[146,16])
  assert.ok(ctx.alpha(128,16)>0)
  assert.equal(ctx.alpha(124,16)+ctx.alpha(132,16),0)
})
