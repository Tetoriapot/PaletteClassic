// dist は手書きの原本。配信用コピーにだけ、内容から求めたキャッシュ名を付ける。
'use strict'
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { createHash } = require('node:crypto')

const source = path.resolve(__dirname, '../dist')
const output = path.resolve(__dirname, '../build/dist')
const worker = fs.readFileSync(path.join(source, 'sw.js'), 'utf8')
const scope = 'https://example.invalid/PaletteClassic/'
const urls = vm.runInNewContext(worker + '\nurls', {
  URL, self: {registration: {scope}, addEventListener() {}}
})
const files = [...urls.map(url => path.basename(url)), 'sw.js'].sort()
const digest = createHash('sha256')
const contents = new Map()
for (const name of files) {
  const file = path.join(source, name)
  if (!fs.lstatSync(file).isFile() || !/\.(js|html|css|webmanifest|png|svg|webp)$/.test(name)) {
    throw Error('配信できないファイルです。' + name)
  }
  const data = fs.readFileSync(file)
  if (!data.length) throw Error('ファイルが空です。' + name)
  if (name.endsWith('.js')) new vm.Script(data.toString(), {filename:name})
  digest.update(name).update(String(data.length)).update(data)
  contents.set(name, data)
}
const version = digest.digest('hex').slice(0, 20)
const updated = worker.replace("prefix + 'v3'", "prefix + 'v3-" + version + "'")
if (updated === worker) throw Error('sw.js のキャッシュ名を確認してください。')
contents.set('sw.js', updated)

fs.mkdirSync(output, {recursive:true})
for (const item of fs.readdirSync(output, {withFileTypes:true})) {
  if (!item.isFile() || !contents.has(item.name)) throw Error('配信先に別のファイルがあります。' + item.name)
}
for (const [name,data] of contents) fs.writeFileSync(path.join(output, name), data)
console.log('build/dist  ' + contents.size + ' files  ' + version)
