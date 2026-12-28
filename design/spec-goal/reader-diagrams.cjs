// The SVGs are laid out at build time so the demo works without a diagram runtime.
const assert = require('node:assert/strict')
const text = (x,y,label,cls='',anchor='middle') =>
  `<text x="${x}" y="${y}" class="${cls}" text-anchor="${anchor}">${label}</text>`
const path = (d,cls='') => `<path class="wire ${cls}" d="${d}"/>`
const box = (x,y,w,h,cls,r=9) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" class="${cls}"/>`

function schemaDiagram(model, subject, before) {
  const who = 'auth_organization_' + subject
  const assign = 'customer_' + subject + '_role'
  const role = 'customer_access_role'
  const fk = subject + '_id'
  const W = 282
  const L = 15, R = 355
  const out = []
  function table(x,y,name,fields,status='existing'){
    const h = 43+fields.length*28
    const short = name.replace(/^customer_/,'')
    assert(model.includes('  '+name+' {'),name)
    const entity=model.split('  '+name+' {')[1].split('  }')[0]
    const rows = fields.map(([field,kind,hint='',state=''],i)=>{
      assert(entity.includes(' '+field+' ')||entity.includes(' '+field+'\n'),name+'.'+field)
      const top=y+38+i*28
      return (state?box(x+1,top,W-2,27,'fill-'+state,0):'')+
        text(x+12,top+19,kind,'key','start')+text(x+68,top+19,field,'field','start')+
        text(x+W-10,top+19,hint,'hint','end')
    }).join('')
    const code=status==='added'?'+':status==='edited'?'Δ':'='
    out.push(`<g role="button" class="entity" tabindex="0" data-entity="${name}" aria-label="View proposed columns for ${name}"><title>${name} · View proposed columns</title>
      ${box(x,y,W,h,'frame')}
      ${box(x+1,y+1,W-2,34,'fill-'+status,8)}
      ${text(x+12,y+23,code,'symbol','start')}
      ${text(x+34,y+23,short,'table-name','start')}
      ${rows}</g>`)
  }
  // Cardinalities name both ends of each physical foreign key relationship.
  function join(parent,child,key,d,labels){
    assert(model.includes(parent+' ||--o{ '+child+' : "'+key+'"'),parent+' — '+child)
    out.push(path(d),...labels.map(([x,y,l])=>text(x,y,l,'cardinality')))
  }
  table(L,14,who,[['id','PK']])
  table(R,14,'businesses',[['id','PK']])
  join(who,assign,fk,'M156 85V135',[[142,101,'1'],[132,129,before?'0..1':'0..N']])
  join('businesses',role,'business_id','M496 85V135',[[482,101,'1'],[472,129,'0..N']])
  const status=before?'existing':'edited'
  table(L,135,assign,before?[[fk,'PK, FK'],['role_id','FK']]:[
    ['id','PK','+ new','added'],[fk,'FK','was PK','edited'],['role_id','FK'],['account_scope','','+ enum','added']
  ],status)
  table(R,135,role,[['id','PK'],['business_id','FK'],...before?[]:[['kind','','+ enum','added']]],status)
  const row=before?212:241
  join(role,assign,'role_id',`M297 ${row}H326V186H355`,[[310,row-8,'N'],[343,178,'1']])
  if(!before){
    table(R,305,role+'_permission',[['role_id','PK, FK'],['permission','PK']],'added')
    join(role,role+'_permission','role_id','M496 262V305',[[482,277,'1'],[472,300,'0..N']])
    out.push(text(173,344,'Only when','caption','start'),text(173,365,'scope = selected','field','start'))
    for(const [x,kind] of [[L,'account'],[R,'linked_account']]){
      const link=assign+'_'+kind
      const k=subject+'_role_id'
      table(x,458,link,[[k,'PK, FK'],[kind+'_id','PK, FK']],'added')
      table(x,603,kind+'s',[['id','PK']])
      join(assign,link,k,x===L?'M156 290V458':'M156 430H496V458',
        x===L?[[142,308,'1'],[132,452,'0..N']]:[[472,452,'0..N']])
      join(kind+'s',link,kind+'_id',`M${x+141} 557V603`,[[x+117,574,'0..N'],[x+128,598,'1']])
    }
  }
  const desc=before?`The ${fk} primary key limits each ${subject} to one role.`:
    `Each ${subject} can have many assignments. Each assignment points to one role, and selected scope stores its bank and linked accounts separately. A role can have many permissions.`
  return `<svg class="erd" viewBox="0 0 652 ${before?251:690}" role="group" aria-label="${desc}">${out.join('')}</svg>`
}

function schema(model){
  const button=(group,value,label,active)=>`<button data-${group}="${value}" aria-pressed="${active}">${label}</button>`
  const views=['member','invitation'].flatMap(subject=>['before','proposed'].map(version=>
    `<div data-view="${subject}-${version}" ${subject==='member'&&version==='proposed'?'':'hidden'}>${schemaDiagram(model,subject,version==='before')}</div>`
  )).join('')
  return `<figure class="technical" id="schema-changes">
    <figcaption>Assignment schema<button class="large-diagram">Enlarge ↗</button></figcaption>
    <div class="tools">
      <div role="group" aria-label="Assignment type">${button('subject','member','Member',true)}${button('subject','invitation','Invitation',false)}</div>
      <div role="group" aria-label="Version">${button('version','before','Before',false)}${button('version','proposed','Proposed',true)}</div>
    </div>
    <div class="legend"><span class="existing">= Existing</span><span class="edited">Δ Changed</span><span class="added">+ New</span></div>
    <div class="canvas" tabindex="0" aria-label="Database tables and cardinalities">${views}</div>
    <footer>Names omit the customer_ prefix. Select a table for its proposed columns.</footer>
    <div class="inspector" hidden></div></figure>`.replace(/\n\s*/g,'')
}


function access(){
  const nodes=[]
  const group=(id,body)=>nodes.push(`<g data-step="${id}">${body}</g>`)
  const edge=(id,d,x,y,label)=>group(id,path(d,'arrow')+(label?text(x,y,label,'route-label','start'):''))
  function gate(id,y,label){
    group(id,`<path class="decision" d="M37 ${y}h307l22 24-22 24H37L15 ${y+24}Z"/>`+text(191,y+30,label,'gate'))
  }
  function result(id,x,y,ok,caption) {
    group(id,box(x,y,180,60,ok?'pass':'reject',15)+text(x+90,y+24,ok?'Allow':'Deny','gate')+text(x+90,y+44,caption,'note-text'))
  }
  group('start',box(15,14,351,57,'entry')+text(191,37,'BusinessAccess.require','method')+text(191,57,'actor · permission key · account?','note-text'))
  edge('read','M191 71V100')
  gate('loaded',102,'Current grants loaded?')
  edge('valid','M191 150V185',201,174,'Yes')
  gate('active',187,'Active in this business?')
  edge('lookup','M191 235V270',201,259,'Yes')
  gate('key',272,'Key in the catalog?')
  edge('known','M191 320V355',201,344,'Yes')
  gate('admin',357,'Admin?')
  edge('readError','M366 126H424V211H452',378,117,'No')
  edge('blocked','M366 211H452',378,202,'No')
  edge('unknown','M366 296H424V211H452',378,287,'No')
  result('stop',454,181,false,'Typed failure')
  edge('owner','M366 381H452',384,372,'Yes')
  result('full',454,351,true,'All registered keys')
  edge('ordinary','M191 405V432H326V455',201,426,'No')
  group('scope',box(173,457,306,39,'entry')+text(326,482,'Which action is requested?','gate'))
  for (const [id,x,title,lines] of [
    ['business',111,'Business-wide',['Any assignment','grants the key.']],
    ['account',326,'Existing account',['Same assignment has','the key and the account.']],
    ['create',541,'Open or connect',['Same assignment has','the key and “all” scope.']]
  ]){
    const from = id==='account'?'M326 496V531':`M326 496V513H${x}V531`
    edge(id+'In',from)
    group(id,box(x-101,533,202,86,'branch')+text(x,559,title,'gate')+
      text(x,583,lines[0],'note-text')+text(x,603,lines[1],'note-text'))
    edge(id+'Out',`M${x} 619V640H326V657`)
  }
  group('match','<path class="decision" d="M173 659H479L501 684L479 709H173L151 684Z"/>'+text(326,690,'Any assignment matches?','gate'))
  edge('granted','M235 709V730H150V754',165,723,'Yes')
  edge('refused','M417 709V730H502V754',456,723,'No')
  result('pass',60,756,true,'Continue use case')
  result('deny',412,756,false,'No matching grant')
  const common='start read loaded valid active lookup key known admin '
  const match=common+'ordinary scope '
  const examples=[
    ['All paths','','One joined read per call. A denial stops the use case before approval or provider calls.'],
    ['Pay · Operating',match+'accountIn account accountOut match granted pass','Allowed. Payments operator grants bill payment on Operating. Approval policy still applies.'],
    ['Pay · Payroll',match+'accountIn account accountOut match refused deny','Denied. Bookkeeper covers Payroll but cannot pay bills. Payments operator covers other accounts.'],
    ['View bills',match+'businessIn business businessOut match granted pass','Allowed. Bookkeeper grants bill.view across the business. No account match is required.'],
    ['Open account',match+'createIn create createOut match refused deny','Denied. This member holds account.manage on selected accounts only. Opening requires all accounts.'],
    ['Admin · known key',common+'owner full','Allowed. An active Admin has every registered key, including newly added ones.'],
    ['Unknown key','start read loaded valid active lookup key unknown stop','Denied under R8. For Admin, the order of this check is still open.'],
    ['Disabled member','start read loaded valid active blocked stop','Denied. A disabled membership fails even with a valid session.'],
    ['Read error','start read loaded readError stop','Denied. A failed read cannot fall back to permissions cached in a session.']
  ]
  return `<figure class="technical" id="permission-check">
    <figcaption>Permission evaluation<button class="large-diagram">Enlarge ↗</button></figcaption>
    <div class="tools"><label>Trace a request <select data-trace>${examples.map(([label,steps,desc])=>`<option data-steps="${steps}" data-description="${desc}">${label}</option>`).join('')}</select></label></div>
    <div class="trace-info" aria-live="polite">${examples[0][2]}</div>
    <div class="canvas" tabindex="0" aria-label="Permission flowchart">
      <svg viewBox="0 0 652 831" role="img" aria-label="Read current grants. Reject read errors, inactive or foreign members and unknown keys. Admin passes for registered keys. Otherwise require a grant matching the action scope.">
        <defs><marker id="tip" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0 0L6 3L0 6Z" fill="context-stroke"/></marker></defs>
        ${nodes.join('')}
      </svg>
    </div>
    <footer>Proposed order · R8 rejects unknown keys before the Admin check.</footer>
  </figure>`.replace(/\n\s*/g,'')
}

module.exports = model => ({access:access(),schema:schema(model)})

