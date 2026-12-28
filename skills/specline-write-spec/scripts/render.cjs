// Usage: node render.cjs path/to/spec.md [path/to/preview.html]
const fs = require('node:fs')
const path = require('node:path')
const { createRequire } = require('node:module')
// Downloads carry a self-contained copy of the reader assets and its two runtime libraries.
const bundled = path.join(__dirname, '../assets')
const installed = fs.existsSync(path.join(bundled,'marked.cjs'))
const reader = installed ? bundled : path.resolve(__dirname, '../../../design/spec-goal')
const { gallery, decisions, html } = require(path.join(reader,'reader-components.cjs'))
const asset = file => fs.readFileSync(path.join(reader,file),'utf8')
const mermaid = installed ? null : require.resolve('../../../packages/ui/node_modules/mermaid/package.json')
const { marked } = mermaid ? createRequire(mermaid)('marked') : require(path.join(reader,'marked.cjs'))
const input = process.argv[2]
if (!input || !input.endsWith('.md')) throw Error('Expected reader Markdown: node render.cjs spec.md [preview.html]')
const src = fs.realpathSync(input)
const output = path.resolve(process.argv[3] || src.slice(0,-3)+'.html')
if (!output.endsWith('.html')) throw Error('Output must be an HTML file')
const dir = path.dirname(src)
const config = src.slice(0,-3)+'.screens.json'
const focus = fs.existsSync(config) ? JSON.parse(fs.readFileSync(config,'utf8')) : {}
const markdown = fs.readFileSync(src,'utf8').replace(/\r\n/g,'\n')
const tokens = marked.lexer(markdown)
if (tokens[0]?.type!=='heading'||tokens[0].depth!==1) throw Error('Start the local document with # Title. Use ## for chapters.')
const title = tokens.shift().text
const used = new Set()
function idFor(text) {
  const name = text.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}_ -]/gu,'').replaceAll(' ','-') || 'topic'
  let id=name
  for(let n=1;used.has(id);n++) id=name+'-'+n
  used.add(id)
  return id
}

function screen(image,i) {
  const file=fs.realpathSync(path.resolve(dir,decodeURIComponent(image.href)))
  if(!file.startsWith(dir+path.sep) || !file.toLowerCase().endsWith('.png')) throw Error('Use local PNG files in the document directory or below')
  const data=fs.readFileSync(file)
  if(data.subarray(0,8).toString('hex')!=='89504e470d0a1a0a') throw Error('Invalid PNG '+file)
  const rect=Object.hasOwn(focus,image.href)?focus[image.href]:null
  if(rect && (!Array.isArray(rect)||rect.length!==4||!rect.every(Number.isFinite))) throw Error('Invalid focus rectangle for '+image.href)
  if(!image.text.trim()) throw Error('Provide a description for '+image.href)
  return {src:'data:image/png;base64,'+data.toString('base64'),width:data.readUInt32BE(16),
    height:data.readUInt32BE(20),alt:image.text,label:image.title||'View '+(i+1),caption:image.text,focus:rect}
}
const renderer = new marked.Renderer()
let diagrams=0
renderer.html = ({text}) => /^<\/?(details|summary)>$/.test(text.trim())?text:''
renderer.image = () => { throw Error('Place images in their own paragraph, with one line per state') }
renderer.link = function(token) {
  if(!/^(https?:\/\/|#|\.{1,2}\/|[\p{L}\p{N}_-]+[./])/iu.test(token.href) || Array.from(token.href).some(c=>c.charCodeAt(0)<32)) throw Error('Unsupported link '+token.href)
  return marked.Renderer.prototype.link.call(this,token)
}
renderer.paragraph = function(token) {
  const items = token.tokens.filter(t=>t.type!=='text'||t.text.trim())
  if(items.length && items.every(t=>t.type==='image')) return gallery('Screens',items.map(screen))
  return marked.Renderer.prototype.paragraph.call(this,token)
}
renderer.code = function(token) {
  if(token.lang!=='mermaid') return marked.Renderer.prototype.code.call(this,token)
  diagrams++
  return '<figure class="canvas"><pre class="mermaid">'+html(token.text)+'</pre></figure>'
}
renderer.heading = function(token) {
  const depth=token.depth
  const label=this.parser.parseInline(token.tokens)
  return `<h${depth} id="${idFor(token.text)}">${label}</h${depth}>`
}
const parse = list=>decisions(marked.parser(list,{renderer})).replace(/<table>[\s\S]*?<\/table>/g,'<div class="scroll">$&</div>')
const intro=[],parts=[]
for(const t of tokens){
  if(t.type==='heading'&&t.depth===1)throw Error('Use one title and ## for each chapter.')
  if(t.type==='heading'&&t.depth===2)parts.push({name:t.text,body:[]})
  else (parts.at(-1)?.body || intro).push(t)
}
if(!parts.length)throw Error('At least one ## chapter is required')
const heading=`<div class="hero"><h1>${html(title)}</h1>${parse(intro)}</div>`
const menu=[],options=[]
function nav(id,name,number,n){
  const label=html(name)
  menu.push(`<a href="#${id}">${number}<span>${label}</span></a>`)
  options.push(`<option value="${id}">${n} ${label}</option>`)
}
const article=parts.map(({name,body},i)=>{
  const id=idFor(name)
  const number=name.match(/^(\d+)\s+/)
  const n=number?.[1] || String(i+1).padStart(2,'0')
  const prefix='<span class="num">'+n+'</span>'
  const label=name.replace(/^\d+\s+/,'')
  nav(id,label,prefix,n)
  const markup=parse(body)
  return `<section id="${id}">${i===0?heading:''}<h2>${prefix}${html(label)}</h2>${markup}</section>`
}).join('')
for(const [,target] of article.matchAll(/href="#([^"]+)"/g)){
  if(!used.has(decodeURIComponent(target))&&!article.includes('id="'+target+'"'))throw Error('Unknown target #'+target)
}
const library = mermaid ? path.join(path.dirname(mermaid),'dist/mermaid.min.js') : path.join(reader,'mermaid.min.js')
const lib=diagrams?fs.readFileSync(library,'utf8').replace(/<\/script/gi,'<\\/script'):''
const doc=`<!doctype html><html lang="${/[\u010D\u0159\u016F]/i.test(markdown)?'cs':'en'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${html(title)}</title>
<style>${asset('reader.css')}
pre{overflow:auto;padding:12px}pre.mermaid{text-align:center;white-space:pre-wrap}
pre.mermaid svg{height:auto;min-width:420px}
article{overflow-wrap:anywhere}
</style></head>
<body><div id="app"><header><b class="brand">specline</b><span class="trail">${html(title)}</span></header>
<select id="jump" aria-label="Contents">${options.join('')}</select>
<div class="layout"><nav>${menu.join('')}</nav><main tabindex="0"><article>${article}</article></main></div></div>
<script>${lib}
</script><script>
${asset('reader-gallery.js')}
const main=document.querySelector('main'), select=document.querySelector('#jump')
const links=[...document.querySelectorAll('nav a')]
const target=a=>document.getElementById(decodeURIComponent(a.hash.slice(1)))
function track(){
  const active=links.filter(a=>target(a).getBoundingClientRect().top<=main.getBoundingClientRect().top+60).pop()||links[0]
  for(const a of links)a.setAttribute('aria-current',a===active?'location':'false')
  select.value=target(active).id
}
function jump(id) {
  const t=document.getElementById(id)
  if(!t)return
  main.scrollTop+=t.getBoundingClientRect().top-main.getBoundingClientRect().top-10
  track()
}
function visit(id){
  history.pushState(null,'','#'+id)
  jump(id)
}
window.addEventListener('popstate',()=>jump(decodeURIComponent(location.hash.slice(1))||target(links[0]).id))
select.onchange=()=>visit(select.value)
main.onscroll=track
document.addEventListener('click',e=>{
  const a=e.target.closest('a[href^="#"]')
  if(a){e.preventDefault();visit(target(a).id);main.focus({preventScroll:true})}
})
if(window.mermaid) {
  mermaid.initialize({startOnLoad:false,securityLevel:'strict',theme:'neutral',flowchart:{htmlLabels:false}})
  mermaid.run().then(track).catch(error=>console.error(error.message))
}
jump(decodeURIComponent(location.hash.slice(1)))
track()
</script></body></html>`
fs.writeFileSync(output,doc)
console.log(output,parts.length+' chapters, '+diagrams+' diagrams')
