// 開発用。dist 直下の静的ファイルのみをローカルPCで配信する。
'use strict'
const {createServer}=require('node:http')
const {readdirSync,readFile}=require('node:fs')
const {join,extname}=require('node:path')
const dist=join(__dirname,'..','dist')
const media={
  '.webmanifest':'application/manifest+json', '.html':'text/html; charset=utf-8',
  '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8',
  '.webp':'image/webp', '.png':'image/png', '.svg':'image/svg+xml'
}
function route(req,res){
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405,{Allow:'GET, HEAD'});res.end();return}
  let name=req.url.split('?')[0].slice(1)||'index.html'
  const mime=media[extname(name)]
  if(!mime||!readdirSync(dist,{withFileTypes:true}).some(f=>f.isFile()&&f.name===name)){
    res.writeHead(404);res.end('Not found');return
  }
  readFile(join(dist,name),(err,body)=>{
    if(err){res.writeHead(404);res.end('Not found');return}
    res.writeHead(200,{'Content-Type':mime,'Cache-Control':'no-store','Content-Length':body.length})
    res.end(req.method==='HEAD'?undefined:body)
  })
}
if(require.main===module){
  const port=Number(process.argv[2]||4173)
  if(!Number.isInteger(port)||port<1||port>65535)throw Error('ポートは 1〜65535 で指定してください。')
  const server=createServer(route)
  server.on('error',err=>{
    console.error(err.code==='EADDRINUSE'?'このポートは使用中です。別のポートを指定してください。例  npm start -- 4180':err.message)
    process.exitCode=1
  })
  server.listen(port,'127.0.0.1',()=>console.log('Palette Classic   http://127.0.0.1:'+port+'/   終了は Ctrl+C'))
}
module.exports={route}
