// A single viewer preserves the selected state when switching between crop and original.
;(()=>{
  const viewer=document.createElement('dialog')
  viewer.className='screen-viewer'
  viewer.setAttribute('aria-label','Screen details')
  viewer.innerHTML='<div class="viewer-tools"><strong></strong><button class="prev" aria-label="Previous screen">←</button><button class="next" aria-label="Next screen">→</button><button class="scale" aria-pressed="false">1:1</button><button class="close">Close ×</button></div><div class="viewer-body" tabindex="0"></div><footer></footer>'
  document.getElementById('app').append(viewer)
  const body=viewer.querySelector('.viewer-body')
  const scale=viewer.querySelector('.scale')
  let active
  function original(){
    const {slide,index,tabs}=active
    const img=slide.querySelector('img').cloneNode()
    img.removeAttribute('style')
    img.loading='eager'
    body.replaceChildren(img)
    body.scrollTop=body.scrollLeft=0
    viewer.querySelector('strong').textContent=tabs[index].textContent+' · '+(index+1)+' / '+tabs.length
    viewer.querySelector('footer').textContent=slide.dataset.caption
    viewer.querySelectorAll('.prev,.next').forEach(button=>button.disabled=tabs.length<2)
  }
  for(const figure of document.querySelectorAll('.screens')){
    const tabs=[...figure.querySelectorAll('[data-index]')]
    const slides=[...figure.querySelectorAll('.slide')]
    const state={tabs,index:0,slide:slides[0],change}
    function change(next){
      const index=(next+tabs.length)%tabs.length
      state.index=index
      state.slide=slides[index]
      tabs.forEach((tab,i)=>{
        tab.setAttribute('aria-pressed',String(i===index))
        slides[i].hidden=i!==index
      })
      figure.querySelector('footer span').textContent=state.slide.dataset.caption
      figure.querySelector('footer small').textContent=(index+1)+' / '+tabs.length
      if(viewer.open)original()
    }
    tabs.forEach((tab,i)=>{
      tab.onclick=()=>change(i)
      tab.onkeydown=e=>{
        if(!['ArrowLeft','ArrowRight'].includes(e.key))return
        e.preventDefault()
        change(i+(e.key==='ArrowRight'?1:-1))
        tabs[state.index].focus({preventScroll:true})
      }
    })
    for(const button of figure.querySelectorAll('.zoom,.expand'))button.onclick=()=>{
      active=state
      state.opener=button
      scale.setAttribute('aria-pressed','false')
      body.classList.remove('native')
      original()
      viewer.showModal()
      viewer.querySelector('.close').focus()
    }
  }
  viewer.querySelector('.close').onclick=()=>viewer.close()
  viewer.onclose=()=>{
    if(active) (active.opener.classList.contains('expand')?active.opener:active.slide.querySelector('.zoom')).focus({preventScroll:true})
  }
  viewer.querySelector('.prev').onclick=()=>active.change(active.index-1)
  viewer.querySelector('.next').onclick=()=>active.change(active.index+1)
  viewer.onkeydown=e=>{
    if(body.classList.contains('native') && e.target===body)return
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault()
      active.change(active.index+(e.key==='ArrowRight'?1:-1))
    }
  }
  scale.onclick=()=>{
    scale.setAttribute('aria-pressed',String(body.classList.toggle('native')))
    body.scrollTop=body.scrollLeft=0
  }
})()
