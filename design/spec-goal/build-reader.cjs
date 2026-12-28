// Run with node design/spec-goal/build-reader.cjs after changing reader.md.
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const { createRequire } = require('node:module')
const { marked } = createRequire(require.resolve('../../packages/ui/node_modules/mermaid/package.json'))('marked')
const read = file => fs.readFileSync(path.join(__dirname, file), 'utf8')
const source = read('permissioning.md')
const base = read('permissioning.html')
const md = read('reader.md')
const between = (s,a,b) => s.slice(s.indexOf(a), s.indexOf(b,s.indexOf(a)+a.length))
const slug = t => t.toLowerCase().replace(/[^a-z0-9_ -]/g,'').replaceAll(' ','-')
const esc = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const parse = s => marked.parse(s).replace(/<table>[\s\S]*?<\/table>/g, '<div class="scroll">$&</div>')
const refs = Object.fromEntries([...source.matchAll(/^## ([RD]\d+) · (.+)\n([\s\S]*?)(?=^#)/gm)].map(([,id,title,text])=>
  [id,{title,text:text.trim().split('\n\n').slice(1).join('\n\n')}]))
const mapped = [...md.matchAll(/<!-- refs (.*?) -->/g)].flatMap(m=>m[1].split(' '))
assert.equal(Object.keys(refs).length,52)
assert.deepEqual(mapped.sort(), Object.keys(refs).sort())
assert.equal(md.match(/^#### Q\d/gm).length,4)
assert.deepEqual([...md.matchAll(/^\| (D\d+) \|/gm)].map(m=>m[1]).sort(),Object.keys(refs).filter(k=>k.startsWith('D')).sort())
const originalKeys = [...source.matchAll(/^\*\*.+?\*\* · \x60([^\x60]+)\x60$/gm)].map(m=>m[1])
assert.equal(originalKeys.length,20)
assert.deepEqual([...between(md,'<details>','</details>').matchAll(/^\| .+? \| \x60([^\x60]+)\x60 \|/gm)].map(m=>m[1]), originalKeys)

const notes = {
 D1:'Čtenář zná produkt. Úvod proto popisuje jen dnešní omezení, požadovanou změnu a hranice první dodávky.',
 R1:'Pravidlo je uvedené před příkladem. Dvě přiřazení stačí k ukázce, proč se nesmějí kombinovat oprávnění z jedné role s účty druhé.',
 R9:'U prvního nastavení vymezujeme, kdo ho smí měnit. Čtenář to potřebuje vědět dřív, než začne číst o jednotlivých rolích.',
 D2:'Pro výběr role stačí vědět, k čemu slouží. Přesné klíče najde vývojář v katalogu.',
 D20:'Obrázek ukazuje dopad změny na konkrétního člověka. Důsledek je vysvětlený i bez otevření obrázku.',
 R3:'Původně se přístup k novému účtu řešil v požadavcích, výjimkách i rozhodnutích. Tady stačí porovnat poslední sloupec.',
 R20:'Co když před přijetím pozvánky zmizí jeden z účtů? Výjimka patří přímo ke kroku, kde nastane.',
 R23:'Stejná akce může být zakázaná na viditelném účtu i na skrytém účtu. Tabulka ukazuje rozdíl, který musí zůstat patrný při návrhu obrazovek.',
 R26:'Dvě větve kontroly mají různé důsledky. U zamítnuté platby je důležité přesně určit, co už se nesmí stát.',
 R2:'Vyjmenování platebních metod vymezuje rozsah. Samostatný odstavec rozlišuje oprávnění schvalovat od pravidel schvalování.',
 R7:'Měníme vždy jedinou věc. Odebrání role jednomu člověku má jiný dopad než změna oprávnění v celé roli.',
 R28:'Podmínka zastavení migrace je hned v prvním odstavci. Čtenář ji musí najít i bez otevření technické části.',
 R8:'Rozpor mezi požadavkem a původním pořadím kontrol zůstává viditelný. Při přepisu jsme ho nerozhodli za tým.',
 D13:'Přepnutím Before a Proposed uvidíš změnu primárního klíče. Přepínač pro pozvánky ukazuje stejný princip bez zdvojení všech tabulek.',
 R32:'Test pokrývá různé úrovně přístupu i šířky obrazovky. Čtenář ví, které kombinace ověřit.',
 Q:'U každé otázky je vidět, co čeká na rozhodnutí a jak se má produkt do té doby chovat.',
 catalog:'Katalog obsahuje přesné klíče a výchozí hodnoty. Základní pravidlo pro rozsah oprávnění zůstává viditelné i se zavřeným katalogem.',
}
function note(k,ids=[]){
  assert(notes[k],k)
  return `<aside lang="cs" class="note"><b>Proč takhle</b> ${notes[k]}<div>${ids.map(id=>`<button data-ref="${id}" title="${refs[id].title}">${id}</button>`).join('')}</div></aside>`
}
const screens = [...source.matchAll(/^!\[(.+?)\]\((\S+) "(.+?)"\)/gm)]
const components = require('./reader-components.cjs')
const sets = require('./screen-views.cjs')
assert.deepEqual(Object.values(sets).flatMap(a=>a[1].map(row=>row[0])).sort((a,b)=>a-b),Array.from({length:14},(_,i)=>i))
function gallery(k){
 const [title,frames]=sets[k]
 return components.gallery(title,frames.map(([n,label,caption,focus])=>{
   const [,alt,url] = screens[n]
   const data=fs.readFileSync(path.join(__dirname,url))
   return {src:'data:image/png;base64,'+data.toString('base64'),alt,label,caption,focus,
     width:data.readUInt32BE(16),height:data.readUInt32BE(20)}
 }))
}
const model = between(md,'\nerDiagram','\n```')
const figures = require('./reader-diagrams.cjs')(model)
const [intro,...chunks] = md.split(/^## /m)
const sections = chunks.map((c,i)=>{
 const [title,...lines]=c.trim().split('\n')
 const body = lines.join('\n')
   .replace(/<!-- (gallery|figure) (\w+) -->[\s\S]*?<!-- end -->/g,(_,type,k)=>type==='gallery'?gallery(k):figures[k])
   .replace(/<!-- refs (.*?) -->/g,(_,list)=>note(list.split(' ')[0],list.split(' ')))
 const id=slug(title)
 let markup=parse(body).replace('</details>','</details>'+note('catalog'))
 if(i===8){
   markup=markup.replace(/<(h[34])>(Q[1-4] .+?|Other follow-ups|Open questions|Decisions)<\/h[34]>/g,(_,tag,t)=>`<${tag} id="${slug(t)}">${t}</${tag}>`)
   markup=components.decisions(markup,true)+note('Q')
 }
 if(i<8) markup=markup.replace(/<h3>([^<]+)<\/h3>/g,(_,label)=>'<h3 id="'+id+'-'+slug(label)+'">'+label+'</h3>')
 return {title,id,body:markup}
})
assert.equal(sections.length,12)
const number = i => '<span class="num">'+String(i+1).padStart(2,'0')+'</span>'
const clean = title => title.replace(/^0\d /,'')
const menu = sections.map(({id,title},i)=>`<a href="#${id}">${number(i)}<span>${clean(title)}</span></a>`).join('')
const options = sections.map(({id,title},i)=>`<option value="${id}">${String(i+1).padStart(2,'0')} ${clean(title)}</option>`).join('')
const hero = '<div class="hero">'+base.match(/<svg class="art"[\s\S]*?<\/svg>/)[0]+parse(intro)+'</div>'
const article = sections.map(({id,title,body},i)=>`<section id="${id}">${i===0?hero:''}<h2>${number(i)}${clean(title)}</h2>${body}</section>`).join('')
// Keep technical references accessible even when reading the HTML offline.
function steps(_,diagram) {
 const people=Object.fromEntries([...diagram.matchAll(/(?:actor|participant) (\w+) as (.+)/g)].map(m=>m.slice(1)))
 return '<ol>'+diagram.split('\n').map(l=>{
   const match=l.trim().match(/^(\w+)-+>>(\w+): (.+)/)
   if(match) return `<li><b>${people[match[1]]} → ${people[match[2]]}</b><br>${esc(match[3])}</li>`
   return /^\s*(alt |opt |else |Note )/.test(l)?'<li class="condition">'+esc(l.trim().replace(/^Note over [^:]+: |^(alt|opt) /,'').replace(/^else /,'Otherwise · '))+'</li>':''
 }).join('')+'</ol>'
}
const diagram = between(source,'\nerDiagram','\n```')
const links=[...diagram.matchAll(/^  (\w+) \S+ (\w+) : "(\w+)"/gm)]
assert.equal(links.length,17)
for (const [row] of links) assert(model.includes(row),row)
const columns=Object.fromEntries([...source.slice(source.indexOf('## customer_access_role\n')).matchAll(/^## (\w+)\n([\s\S]*?)(?=^## |(?![\s\S]))/gm)]
  .map(([,name,body])=>['columns-'+name,parse('### '+name+'\n'+body)]))
assert.equal(Object.keys(columns).length,14)
const supplement = {
 ...columns,
 'map-changes-to-modules':parse(between(source,'## Map changes to modules','# Follow a request')),
 'follow-a-request':parse(between(source,'# Follow a request','# Data').replace(/```mermaid\nsequenceDiagram([\s\S]*?)```/g,steps)),
 'data':'<h2>Table relationships</h2>'+parse('| Parent | Referencing table | Foreign key |\n| --- | --- | --- |\n'+links.map(([,a,b,c])=>`| ${a} | ${b} | ${c} |`).join('\n')),
 'keys-cascades-and-business-locks':parse(between(source,'## Keys, cascades and business locks','## customer_access_role\n').replace(' Use the `drizzle-migrations` skill.','').replace('Full columns and relationships: the Data model section and `data-model.json`. ','')),
 'customer_access_role':parse(source.slice(source.indexOf('## customer_access_role\n'))),
 'what-a-role-grants':parse(between(source,'# What a role grants','## When no account exists yet')),
 ...Object.fromEntries(Object.entries(refs).map(([id,r])=>[id,parse('## '+id+' · '+r.title+'\n\n'+r.text)]))
}
const content=article.replace(/href="permissioning.md#([^"]+)"/g,(_,k)=>{
 assert(supplement[k],k)
 return `href="#${k}" data-ref="${k}"`
})
const extras=Object.entries(supplement).map(([k,val])=>`<template id="ref-${k}">${val}</template>`).join('')
const html=`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Permissioning · Specline</title>
<style>${read('reader.css')}</style></head>
<body><div id="app" class="permissioning">
${between(base,'<header>','<div class="modes"')}
<button lang="cs" id="toggle" aria-pressed="false">Poznámky k textu</button></header>
<select id="jump" aria-label="Jump to section">${options}</select>
<div class="layout"><nav aria-label="Contents">${menu}</nav>
<main tabindex="0" aria-label="Permissioning"><article>${content}</article></main></div>
<dialog aria-label="Details"><form method="dialog"><button>Close ×</button></form><div id="detail"></div></dialog>
${extras}</div>
<script>
const $=s=>document.querySelector(s)
const main=$('main'), dialog=$('dialog'), detail=$('#detail')
const links=[...document.querySelectorAll('nav a')]
const sections=links.map(a=>document.getElementById(a.hash.slice(1)))
let current
function track(){
 const active=sections.filter(s=>s.getBoundingClientRect().top<=main.getBoundingClientRect().top+56).pop() || sections[0]
 if(active===current)return
 current=active
 for(const a of links) a.setAttribute('aria-current',a.hash==='#'+active.id?'location':'false')
 $('#jump').value=active.id
 const item=links[sections.indexOf(active)]
 const nav=item.parentElement
 const offset=item.getBoundingClientRect().top-nav.getBoundingClientRect().top
 if(offset<0 || offset+item.offsetHeight>nav.clientHeight)nav.scrollTop+=offset-40
}
function jump(id){
 const target=document.getElementById(id)
 if(!target)return
 main.scrollTop+=target.getBoundingClientRect().top-main.getBoundingClientRect().top-(/^H[34]$/.test(target.tagName)?22:0)
 main.focus({preventScroll:true})
 track()
}
$('#toggle').onclick=()=>{
 const anchor=[...main.querySelectorAll('h2,h3,p,figure,table')].find(el=>el.getBoundingClientRect().bottom>main.getBoundingClientRect().top)
 const y=anchor?.getBoundingClientRect().top
 const on=$('#app').classList.toggle('editing')
 $('#toggle').setAttribute('aria-pressed',String(on))
 if(anchor)main.scrollTop+=anchor.getBoundingClientRect().top-y
 track()
}
main.addEventListener('scroll',track)
function visit(id){
 history.pushState(null,'','#'+id)
 jump(id)
}
$('#jump').onchange=e=>visit(e.target.value)
window.addEventListener('popstate',()=>jump(location.hash.slice(1)||sections[0].id))
document.addEventListener('click',e=>{
 const ref=e.target.closest('[data-ref]')
 if(ref){
   e.preventDefault()
   detail.replaceChildren(document.getElementById('ref-'+ref.dataset.ref).content.cloneNode(true))
   dialog.className=''
   dialog.showModal()
   dialog.scrollTop=0
   return
 }
 const link=e.target.closest('a[href^="#"]')
 if(link){e.preventDefault();visit(link.hash.slice(1))}
})
${read('reader-gallery.js')}
${read('reader-interactions.js')}
if(location.hash)jump(location.hash.slice(1))
track()
</script></body></html>`
fs.writeFileSync(path.join(__dirname,'reader.html'),html)
console.log('Verified 32 requirements, 20 decisions, 4 questions, 20 catalog keys, 14 screens and 17 relationships.')

