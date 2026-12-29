'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')
const src=file=>fs.readFileSync(path.join(__dirname,'../dist',file),'utf8')
function section(file,start,end){
 const source=src(file),a=source.indexOf(start),b=source.indexOf(end,a)
 assert.ok(a>=0&&b>a)
 return source.slice(a,b)
}
const setup=section('app.js','const tools=','function toast(')+
 section('shapes.js','const shapes=','function pathData(')+section('tools.js','const gradients=','const paint=S.paint')
function editor(p={}){
 const ctx={clamp:(v,lo,hi)=>Math.min(hi,Math.max(lo,v)),p}
 vm.createContext(ctx)
 vm.runInContext(setup+';Object.assign(globalThis,{tools,shapes,paint:readPaint(p)})',ctx)
 return ctx
}
test('ツール10個と形状10個を独立して選び、無効な設定だけを初期値に戻す',()=>{
 const {tools,shapes,paint}=editor({modes:{pen:'poly',select:'bad',bucket:'bezier'},font:'url(x)',fontSize:99999,
  tip:'square',mix:81,water:-1,stops:[[0,'#ff0000'],[0,'#0000ff']]})
 assert.deepEqual(Object.values(tools),['ペン','鉛筆','水彩','消しゴム','ぼかし','指','グラデーション','塗りつぶし','テキスト','範囲選択'])
 assert.equal(Object.keys(shapes).length,10)
 assert.deepEqual([paint.modes.pen,paint.modes.select,paint.modes.bucket,paint.modes.eraser],['poly','solidRect','bezier','free'])
 assert.deepEqual([paint.font,paint.fontSize,paint.tip,paint.mix,paint.water,paint.stops[1][0]],['sans',48,'square',81,48,100])
})
test('連続直線・集中線・曲線・ベジェ曲線の通過点と終点を区別する',()=>{
 const {shapePaths}=editor(),pts=[{x:2,y:3},{x:28,y:6},{x:9,y:45},{x:22,y:45}]
 const [a,b,c,d]=pts
 assert.deepEqual(shapePaths('poly',pts)[0],pts)
 assert.ok(shapePaths('rays',pts).every(([start],i)=>start===a))
 const curve=shapePaths('spline',pts)[0]
 for(const p of [a,b,c,d])assert.ok(curve.some(v=>v.x===p.x&&v.y===p.y))
 const bezier=shapePaths('bezier',pts)[0]
 assert.equal(bezier.at(-1).x,b.x)
 assert.ok(bezier.some(v=>v.y>25))
})
test('グラデーションの配色と反転は元の登録色を変更しない',()=>{
 const stops=[[0,'#ac1424'],[30,'#33bbaa'],[100,'#0088cc']]
 const ctx=editor({gradient:'custom',reverse:true,stops})
 vm.runInContext(section('tools.js','function gradientStops(','function stripStyle('),ctx)
 assert.deepEqual(JSON.parse(JSON.stringify(ctx.gradientStops({}))),[[0,'#0088cc'],[70,'#33bbaa'],[100,'#ac1424']])
 assert.equal(stops[1][0],30)
 ctx.paint.gradient='rainbow';assert.equal(ctx.gradientStops({}).length,7)
 ctx.paint.gradient='mono';assert.equal(ctx.gradientStops({})[0][1],'#ffffff')
 ctx.paint.gradient='pair';assert.equal(ctx.gradientStops({color:'#112233',previous:'#224466'})[0][1],'#224466')
})
test('判定元の色差と選択範囲で塗りつぶしを制限し、参照層は変更しない',()=>{
 const refs=Uint8ClampedArray.from([0,5,17,120,0].flatMap(r=>[r,0,0,255]))
 const data=new Uint8ClampedArray(20),dest={getImageData:()=>({data:data.slice()}),putImageData:img=>data.set(img.data)}
 const ctx={W:5,H:1,S:{color:'#ff8800',density:255},active:{ctx:dest},entire(){},record(){},edited(){}}
 const app=src('app.js')
 vm.runInNewContext(app.slice(app.indexOf('function bucket(')),ctx)
 const options={reference:{getImageData:()=>({data:refs})},region:[0,1,1,1,1]}
 ctx.bucket(1,0,false,options)
 assert.deepEqual([data[3],data[7],data[11]],[0,255,0])
 ctx.bucket(1,0,false,{...options,tolerance:25})
 assert.deepEqual([data[3],data[7],data[11],data[15],data[19]],[0,255,255,0,0])
 assert.equal(refs[8],17)
})
