const html = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')

// Focus rectangles affect only the initial viewport. The full image stays embedded.
function gallery(title, frames) {
  const tabs=frames.map(({label},i)=>`<button aria-pressed="${i===0}" data-index="${i}">${html(label)}</button>`).join('')
  const slides=frames.map(({src,alt,caption,focus,width,height,label},i)=>{
    const [x,y,w,h]=focus || [0,0,width,height]
    if(x<0||y<0||w<=0||h<=0||x+w>width||y+h>height) throw Error('Invalid screen viewport: '+label)
    const style=`width:${width/w*100}%;left:${-x/w*100}%;top:${-y/h*100}%`
    return `<div class="slide" data-caption="${html(caption)}" ${i?'hidden':''}><button class="zoom" aria-label="View full screen · ${html(label)}"><span style="aspect-ratio:${w}/${h};max-width:${Math.min(800,350*w/h)}px"><img loading="lazy" src="${src}" style="${style}" alt="${html(alt)}"></span></button></div>`
  }).join('')
  return `<figure class="screens"><figcaption>${html(title)}<button class="expand">Full screen ↗</button></figcaption><div class="choices" role="group" aria-label="Screen variants" ${frames.length===1?'hidden':''}>${tabs}</div><div class="viewport">${slides}</div><footer><span aria-live="polite">${html(frames[0].caption)}</span><small>1 / ${frames.length}</small></footer></figure>`
}

function decisions(markup,sourceButtons=false){
  return markup
    .replace(/<p>(<a href="#open-questions">[^<]+<\/a>) · (<a href="#decisions">[^<]+<\/a>)<\/p>/, '<div class="decision-index">$1$2</div>')
    .replace(/<h4 id="(q\d+[^"]*)">(Q\d+) · (.+?)<\/h4>/g,'<h4 class="question" id="$1"><span>$2</span>$3</h4>')
    .replace(/<td>(D\d+)<\/td>/g,(_,id)=>`<td class="decision-id" id="${id.toLowerCase()}">${sourceButtons?'<button title="Original decision" data-ref="'+id+'">'+id+' ↗</button>':id}</td>`)
}

module.exports={html,gallery,decisions}
