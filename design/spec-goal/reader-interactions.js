// Bind diagrams once. Enlarging moves the active figure so the user's selection survives.
for (const figure of document.querySelectorAll('figure.technical')) {
  const button = figure.querySelector('.large-diagram')
  button.onclick = () => {
    const spacer = document.createElement('div')
    spacer.style.height = figure.offsetHeight+'px'
    spacer.style.margin = getComputedStyle(figure).margin
    figure.replaceWith(spacer)
    detail.replaceChildren(figure)
    dialog.className = 'diagram-viewer'
    dialog.showModal()
    dialog.scrollTop = 0
    dialog.addEventListener('close', () => {
      spacer.replaceWith(figure)
      button.focus({preventScroll:true})
      track()
    }, {once:true})
  }
}
const chart = $('#permission-check')
const trace = chart.querySelector('[data-trace]')
trace.onchange = () => {
  const option = trace.selectedOptions[0]
  const path = new Set(option.dataset.steps.trim().split(' '))
  chart.querySelector('.trace-info').textContent = option.dataset.description
  for (const step of chart.querySelectorAll('[data-step]')) {
    step.classList.toggle('inactive', !!option.value && trace.selectedIndex>0 && !path.has(step.dataset.step))
    step.classList.toggle('highlight', trace.selectedIndex>0 && path.has(step.dataset.step))
  }
}
const schema = $('#schema-changes')
const inspector = schema.querySelector('.inspector')
for (const key of ['subject','version']) {
  const choices = schema.querySelectorAll('[data-'+key+']')
  for (const button of choices) button.onclick = () => {
    choices.forEach(other => other.setAttribute('aria-pressed',String(other===button)))
    const mode = ['subject','version'].map(k=>schema.querySelector('[data-'+k+'][aria-pressed=true]').dataset[k]).join('-')
    schema.querySelectorAll('[data-view]').forEach(view=>view.hidden=view.dataset.view!==mode)
    inspector.hidden = true
    schema.querySelectorAll('.selected').forEach(el => el.classList.remove('selected'))
  }
}
for (const table of schema.querySelectorAll('[data-entity]')) {
  function showColumns(){
    schema.querySelectorAll('.selected').forEach(el => el.classList.remove('selected'))
    table.classList.add('selected')
    const close = document.createElement('button')
    close.textContent = 'Close columns ×'
    close.onclick = () => {
      inspector.hidden = true
      table.classList.remove('selected')
      table.focus()
    }
    inspector.hidden = false
    inspector.replaceChildren(close,document.getElementById('ref-columns-'+table.dataset.entity).content.cloneNode(true))
    close.focus({preventScroll:true})
    const scroller = dialog.open ? dialog : main
    scroller.scrollTop += inspector.getBoundingClientRect().top-scroller.getBoundingClientRect().top-80
  }
  table.addEventListener('click',showColumns)
  table.addEventListener('keydown',e=>{
    if(e.key==='Enter'||e.key===' '){e.preventDefault();showColumns()}
  })
}
if (location.hash) {
  const id = location.hash.slice(1)
  if (document.getElementById(id)?.closest('main')) jump(id)
}
