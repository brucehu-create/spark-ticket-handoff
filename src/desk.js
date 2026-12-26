'use strict'
// UI state lives in memory. The signed-off data and the local reading marks are distinct.
const $ = selector => document.querySelector(selector)
const all = selector => [...document.querySelectorAll(selector)]
const trace = JSON.parse($('#snapshot').textContent)
const {rows,gate} = trace
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
})[ch])
const paths = {
  inbox:'M3 14 6 5h12l3 9v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM3 14h5l2 3h4l2-3h5',
  clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3 2',
  check:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M8 12l3 3 5-6',
  tick:'M5 12l5 5 9-10',
  high:'M12 4v16M5 11l7-7 7 7',
  low:'M12 20V4M5 13l7 7 7-7',
  medium:'M5 9h14M5 15h14',
  person:'M15 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M3 20a8 7 0 0 1 12-6M19 13v4M19 20h.01',
  stack:'M3 9V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM4 15h16M6 19h12',
  spark:'M10 3c0 6-2 9-8 9 6 0 8 3 8 9 0-6 2-9 8-9-6 0-8-3-8-9ZM19 2v6m-3-3h6M19 16v5m-2.5-2.5h5',
  box:'M3 7l9-5 9 5v10l-9 5-9-5ZM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5',
  compare:'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM3 9h18M10 9v11',
  desktop:'M4 4h16a2 2 0 0 1 2 2v10a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a2 2 0 0 1 2-2ZM12 17v3M8 21h8',
  keys:'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15h8',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15l6 6',
  sort:'M8 4v16m-4-4 4 4 4-4M16 20V4m-4 4 4-4 4 4',
  close:'M6 6l12 12M6 18 18 6',
  left:'M15 5l-7 7 7 7', right:'M9 5l7 7-7 7', up:'M5 15l7-7 7 7', down:'M5 9l7 7 7-7',
  share:'M6 10H5a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-1M12 14V2M7 7l5-5 5 5',
  sidebar:'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM9 4v16',
  chat:'M6 4h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H9l-5 3v-3a3 3 0 0 1-2-3V8a4 4 0 0 1 4-4ZM7 9h9M7 13h6',
  info:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 11v5M12 7.7v.2',
  warn:'M10.4 4a1.8 1.8 0 0 1 3.2 0l8 14a1.9 1.9 0 0 1-1.6 2.8H4A1.9 1.9 0 0 1 2.4 18ZM12 9v5M12 17v.1',
  file:'M6 2h8l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2ZM13 2v6h6M8 12h7M8 16h5',
  arrow:'M4 12h15M13 5l7 7-7 7', copy:'M9 8h10a1 1 0 0 1 1 1v11H9ZM5 16H4V4h11v1'
}
const icon = name => `<svg aria-hidden="true" class="ico" viewBox="0 0 24 24"><path d="${paths[name]}"/></svg>`
all('[data-icon]').forEach(el=>el.insertAdjacentHTML('afterbegin',icon(el.dataset.icon)))
const names = {all:'全部工单',open:'待核对',done:'已核对',P1:'紧急',P2:'一般',P3:'低优先',HOLD:'转人工'}
// Short display titles for this authored scenario, never part of the model input or output.
const titles = {'Q-01':'修改看板背景色','Q-02':'所有门店无法结账','Q-03':'批量导出报错',
  'Q-04':'故障信息待补充','Q-05':'登录恢复后咨询原因','Q-06':'同步时提示版本冲突'}
const title = row => titles[row.id] || row.id
const level = code => ['P1','P2','P3','HOLD'].includes(code) ? code : 'unknown'
const badge = (code,verbose=false) => `<span class="badge ${level(code)}">${esc(verbose ? (names[code] || '待核')+' · ' : '')}${esc(code || '—')}</span>`
const parseRaw = row => {try{return JSON.parse(row.raw) || {}}catch{return {}}}
const mark = row => {
  const start = row.quote ? row.text.indexOf(row.quote) : -1
  if (start < 0) return esc(row.text)
  return esc(row.text.slice(0,start))+'<mark title="Spark 引用的原文">'+esc(row.quote)+'</mark>'+esc(row.text.slice(start+row.quote.length))
}
const mobile = matchMedia('(max-width: 760px)')
const compact = matchMedia('(max-width: 1040px)')
const reviewed = new Set()
let selected = (rows.find(row=>row.priority==='HOLD') || rows[0]).id
let filter='all', reversed=false, view='board', visible=[], notice, origin, drawer=false
const matches = (row,key) => key==='all' || (key==='open' && !reviewed.has(row.id)) ||
  (key==='done' && reviewed.has(row.id)) || row.priority===key
const detailLink = row => '#board/'+encodeURIComponent(row.id)
function notify(message) {
  clearTimeout(notice)
  $('#status').textContent=message
  notice=setTimeout(()=>$('#status').textContent='',4200)
}
function progress(){
  for(const button of all('[data-filter]')){
    const name=button.dataset.filter
    let counter=button.querySelector('.counter')
    if(!counter){ counter=document.createElement('span');counter.className='counter';button.append(counter) }
    counter.textContent=rows.filter(row=>matches(row,name)).length
    if(view==='board' && filter===name) button.setAttribute('aria-current','true')
    else button.removeAttribute('aria-current')
  }
  for(const tab of all('nav a:not([data-filter])')){
    if(tab.hash==='#'+view) tab.setAttribute('aria-current','page')
    else tab.removeAttribute('aria-current')
  }
  $('#reviewed').textContent='已核对 '+reviewed.size+' / '+rows.length
  $('progress').max=rows.length
  $('progress').value=reviewed.size
  $('#export').disabled=$('#exportSmall').disabled=!reviewed.size
  $('#export').title=reviewed.size?'导出本地 JSON 核对记录':'核对至少一条后就能导出'
}
function empty(title,desc,reset=false){
  return `<div class="empty">${icon('inbox')}<h2>${esc(title)}</h2><p>${esc(desc)}</p>${reset?'<button class="textbutton" id="reset">查看全部工单</button>':''}</div>`
}
function refresh(){
  const query=$('#search').value.toLocaleLowerCase().trim()
  visible=rows.filter(row=>matches(row,filter)&&[row.id,title(row),row.text,row.category,row.scope,row.priority,row.action].join(' ').toLocaleLowerCase().includes(query))
  if(reversed) visible.reverse()
  if(!visible.some(row=>row.id===selected) && visible.length) selected=visible[0].id
  $('#filterName').textContent=names[filter]
  $('#count').textContent=visible.length
  $('#sort').title=reversed?'当前从晚到早，切换到从早到晚':'当前从早到晚，切换到从晚到早'
  $('#sort').setAttribute('aria-pressed',String(reversed))
  $('#queue').innerHTML=visible.map(row=>`<button class="ticket" data-id="${esc(row.id)}" aria-pressed="${row.id===selected}" tabindex="${row.id===selected?'0':'-1'}">
    <span class="subject"><b>${esc(title(row))}</b><time>${esc(row.time)}</time></span>
    <span class="excerpt">${esc(row.text)}</span>
    <span class="foot"><span class="dot ${level(row.priority)}"></span>${row.priority==='HOLD'?'转人工':esc(row.priority)}<i></i>${esc(row.id)}
    ${reviewed.has(row.id)?'<span class="completed">'+icon('check')+'已核对</span>':''}</span>
  </button>`).join('') || empty(query?'没有找到工单':filter==='done'?'还没有核对记录':'当前没有待核工单',query?'试试更短的关键词。':'可切换筛选条件查看其他工单。',true)
  if($('#reset')) $('#reset').onclick=()=>setFilter('all')
  progress()
  read()
}
function read(){
  const index=visible.findIndex(row=>row.id===selected), row=visible[index]
  $('#position').textContent=row?(index+1)+' / '+visible.length:'0 / 0'
  $('#prev').disabled=index<=0
  $('#next').disabled=index<0||index===visible.length-1
  const done=Boolean(row && reviewed.has(row.id))
  $('#review').disabled=!row
  $('#review').setAttribute('aria-pressed',String(done))
  $('#review').innerHTML=icon(done?'check':'tick')+(done?'撤销核对':'标记已核对')
  $('#reader').scrollTop=0
  if(!row){
    $('#reader').setAttribute('aria-label','未选择工单')
    $('#reader').innerHTML=empty('未选择工单','从列表选择一条工单查看详情。')
    $('#board').classList.remove('show-detail')
    return
  }
  const raw=parseRaw(row), hold=row.priority==='HOLD'
  $('#reader').setAttribute('aria-label',row.id+' '+title(row))
  const reason=row.reason || '保留模型建议，等待当班人员确认'
  $('#reader').innerHTML=`<article class="sheet">
    <div class="meta"><b>${esc(row.id)}</b><i></i><span>${esc(row.time)} 收到</span><i></i><span>影响范围${row.scope==='未知'?'未知':' · '+esc(row.scope)}</span></div>
    <div class="heading"><h1>${esc(title(row))}</h1>${badge(row.priority,true)}</div>
    <section class="message"><h2>${icon('chat')}用户原话${row.quote?'<small class="legend">高亮为模型引文</small>':''}</h2>
      <p>${mark(row)}</p>
    </section>
    <div class="action ${hold?'pending':''}">
      <div class="symbol">${icon(hold?'person':'arrow')}</div><div>
      <h2>${hold?'下一步 · 人工追问':'下一步建议'}</h2>
      <p>${esc(row.action)}</p>
      <small>${hold?'核对后仍保留转人工状态。索取截图前，请提醒用户遮盖敏感信息。':'仅供值班人员核实，不会自动执行或回复。'}</small>
      </div>
    </div>
    <section class="basis"><h2>分级依据</h2>
      <div class="decision"><span class="symbol violet">${icon('spark')}</span><div><h3>Spark 判断 ${badge(raw.priority)} <span>${esc(raw.category||'未分类')}</span></h3>
        <p>${esc(raw.action === row.action && raw.quote ? '引用「'+raw.quote+'」' : (raw.action || '请查看模型回复'))}</p></div></div>
      <div class="decision"><span class="symbol blue">${icon('compare')}</span><div><h3>交接结果 ${badge(row.priority)} <span>${esc(row.category)}</span></h3>
        <p>${esc(reason)}</p></div></div>
    </section>
    <details class="evidence"><summary>${icon('right')}查看原始回复与引文<span>${esc(row.ms)} ms</span></summary>
      <p>高亮内容来自模型逐字引用的原话。请核实上下文能否支持判断。</p>
      <pre>${esc(row.raw)}</pre>
      <p>结束原因 ${esc(row.finish)}　输入 ${esc(row.usage.prompt)} tokens　输出 ${esc(row.usage.completion)} tokens</p>
      <a href="#spark" class="textbutton">查看全部模型回复 ${icon('right')}</a>
    </details>
    <div class="sample">${icon('desktop')}合成工单 · 仅在本页保存勾选，离开前请导出记录。</div>
  </article>`
}

function renderRecord(){
  const header=(name,subtitle,aside='')=>`<div class="chapter"><div><h1>${name}</h1><p>${subtitle}</p></div><span>${aside}</span></div>`
  const open=row=>`<a class="open" aria-label="打开 ${esc(row.id)} 工单" href="${detailLink(row)}">${esc(row.id)}${icon('right')}</a>`
  const titleLink=row=>`<div class="rowtitle">${open(row)}<time>${esc(row.time)}</time></div>`
  const section=(heading,body)=>`<div class="records"><div class="columns" aria-hidden="true">${heading}</div>${body}</div>`
  let content=''
  if(view==='input'){
    content=header('原始工单','按收到时间排列。打开编号可回到对应的交接详情。',rows.length+' 条 · '+rows.filter(row=>row.scope==='未知').length+' 条范围未知')
    content+=section('<span>编号 / 时间</span><span>影响范围</span><span>用户原话</span>',rows.map(row=>`
    <article>${titleLink(row)}<div class="scope">${row.scope==='未知'?'<span class="badge HOLD">未知</span>':esc(row.scope)}</div>
      <p class="source">${esc(row.text)}</p></article>`).join(''))
    content+='<p class="hint">'+icon('info')+'逐条发送时间、影响范围和原话。工单编号与预设答案不进入模型请求。</p>'
  }
  if(view==='spark'){
    const seconds=(rows.reduce((sum,row)=>sum+row.ms,0)/1000).toFixed(3)
    content=header('模型回复',esc(trace.model)+' · Q4_K_M · CPU',rows.length+' 次请求 · '+seconds+' 秒')
    content+=section('<span>工单</span><span>模型原始正文</span><span>耗时</span>',rows.map(row=>`
      <article>${titleLink(row)}<details><summary>${icon('right')}<code class="raw">${esc(row.raw)}</code></summary>
      <p>结束原因 ${esc(row.finish)}　输入 ${esc(row.usage.prompt)} tokens　输出 ${esc(row.usage.completion)} tokens</p>
      <code>请求摘要　${esc(row.requestHash)}</code></details><span class="elapsed">${esc(row.ms)} ms</span></article>`).join(''))
    content+=`<details class="evidence"><summary>${icon('right')}模型版本与采样设置</summary><p>HF revision　<code>${esc(trace.revision)}</code></p>
      <pre>${esc(JSON.stringify({runtime:trace.runtime,sampling:trace.sampling,params:trace.params},null,2))}</pre></details>`
  }
  if(view==='gate'){
    const [first,second]=gate.attempts
    content=header('交付检查','SparkACEHarness · '+esc(trace.harness.slice(0,12))+' · 本地文件回执','')
    content+=`<section class="flow">
      <article><div class="symbol orange">${icon('warn')}</div><div>
        <h2>空文件被拦截 <span class="badge HOLD">故障测试</span></h2>
        <p>第一次调用 ${esc(gate.tool)} 返回 ${esc(first.published[0].size)} 字节，交付检查要求重新生成文件。</p>
        <pre>${esc(gate.rejected)}</pre>
      </div></article>
      <article><div class="symbol green">${icon('check')}</div><div>
        <h2>修复后通过检查</h2>
        <p>沿用同一批模型回复重新写入原路径，再次调用 ${esc(second.toolName)}。</p>
        <div class="file">${icon('file')}<b>${esc(gate.published[0].path)}</b><span>${esc(gate.published[0].size.toLocaleString('en-US'))} 字节</span></div>
        <div class="fingerprint"><b>SHA-256</b><code>${esc(gate.sha256)}</code></div>
      </div></article>
    </section>
    <details class="evidence"><summary>${icon('right')}查看两次调用的参数和回执</summary>
    <p>SparkACEHarness　<code>${esc(trace.harness)}</code></p>
    <pre>${esc(JSON.stringify(gate.attempts,null,2))}</pre></details>
    <a class="textbutton follow" href="#check">逐条核验优先级 ${icon('arrow')}</a>`
  }
  if(view==='check'){
    const final=rows.filter(row=>row.match).length
    const before=rows.filter(row=>parseRaw(row).priority===row.expected).length
    content=header('核验对照','优先级与预设相符　模型 '+before+' / '+rows.length+'　交接 '+final+' / '+rows.length, '已核对 '+reviewed.size+' / '+rows.length)
    content+=section('<span>工单</span><span>主题</span><span>预设</span><span>模型</span><span>交接</span><span>结果</span>',rows.map(row=>`
      <article aria-label="${esc(row.id)}，预设 ${esc(row.expected)}，模型 ${esc(parseRaw(row).priority)}，交接 ${esc(row.priority)}">${open(row)}<b>${esc(title(row))}</b>${badge(row.expected)}${badge(parseRaw(row).priority)}${badge(row.priority)}
      <span class="verdict ${row.match?'ok':'diff'}">${icon(row.match?'check':'warn')}${row.match?'一致':'有差异'}</span></article>`).join(''))
    content+=`<section class="checks"><h2>自动检查 <span>${trace.checks.filter(item=>item.pass).length} / ${trace.checks.length}</span></h2>
    ${trace.checks.map(item=>`<p class="${item.pass?'ok':'diff'}">${icon(item.pass?'check':'warn')}<b>${esc(item.name)}</b><span>${esc(item.detail)}</span></p>`).join('')}</section>
    <p class="hint">${icon('info')}勾选记录只表示已阅读。实际升级、回复和处置仍待人工确认。</p>`
  }
  $('#batch').textContent='本地批次  '+trace.run
  $('#page').innerHTML=`<div class="chapter-body ${view}">${content}</div>`
  $('#page').scrollTop=0
}
function showDrawer(open){
  drawer=open && compact.matches
  $('#app').classList.toggle('drawer',drawer)
  $('#rail').inert=compact.matches && !drawer
  $('#workspace').inert=drawer
  $('#veil').hidden=!drawer
  all('.rail-toggle').forEach(el=>el.setAttribute('aria-expanded',String(drawer)))
  if(drawer){origin=document.activeElement;$('.close-rail').focus()}
  else if(origin){origin.focus();origin=null}
}
function route(){
  const [page,id,panel]=location.hash.slice(1).split('/')
  view=['input','spark','gate','check'].includes(page)?page:'board'
  $('#board').hidden=view!=='board'
  $('#record').hidden=view==='board'
  showDrawer(false)
  if(view==='board'){
    if(rows.some(row=>row.id===id)){
      selected=id;filter='all';$('#search').value=''
    }
    $('#board').classList.toggle('show-detail',Boolean(id))
    refresh()
    if(panel==='evidence' && visible.some(row=>row.id===id)) $('#reader .evidence').open=true
    if(mobile.matches && id) $('#reader').focus({preventScroll:true})
    else if(mobile.matches && document.activeElement!==$('#search')) $('.ticket[aria-pressed=true]')?.scrollIntoView({block:'nearest'})
  }else{
    progress()
    renderRecord()
    if(compact.matches) $('#page').focus({preventScroll:true})
  }
}
function setFilter(key){
  filter=key
  $('#search').value=''
  showDrawer(false)
  if(location.hash!=='#board' && (view!=='board'||location.hash)) location.hash='board'
  else route()
  $('#queue').scrollTop=0
}
function choose(id,open=false,focus=false){
  if(!visible.some(row=>row.id===id))return
  selected=id
  const current=all('.ticket').find(item=>item.dataset.id===id)
  for(const item of all('.ticket')){
    item.tabIndex=item===current?0:-1
    item.setAttribute('aria-pressed',String(item===current))
  }
  current.scrollIntoView({block:'nearest'})
  if(focus) current.focus({preventScroll:true})
  read()
  if(open && mobile.matches){
    $('#board').classList.add('show-detail')
    $('#reader').focus({preventScroll:true})
  }
}
function move(offset){
  const index=visible.findIndex(row=>row.id===selected)
  if(visible[index+offset]) choose(visible[index+offset].id)
}
function toggleMark(fromList=false){
  if(!visible.length)return
  const id=selected
  if(reviewed.has(id)) reviewed.delete(id)
  else reviewed.add(id)
  const top=$('#queue').scrollTop
  refresh()
  $('#queue').scrollTop=top
  if(fromList) ($('.ticket[aria-pressed=true]') || $('#reset')).focus()
  if(!visible.length) $('#reset').focus()
  if(visible.length && !fromList && !reviewed.has(selected) && selected!==id) $('.ticket[aria-pressed=true]')?.scrollIntoView({block:'nearest'})
  notify(id+(reviewed.has(id)?' 已核对':' 已撤销核对')+' · '+reviewed.size+' / '+rows.length)
}
function exportLog(){
  if(!reviewed.size)return
  const record={run:trace.run,exportedAt:new Date().toISOString(),csvSha256:gate.sha256,
    rows:rows.map(row=>({id:row.id,priority:row.priority,reviewed:reviewed.has(row.id)}))}
  const blob=new Blob([JSON.stringify(record,null,2)],{type:'application/json'})
  const link=document.createElement('a')
  link.href=URL.createObjectURL(blob)
  link.download='shiftproof-'+trace.run+'.json'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),10000)
  notify('已请求导出 '+rows.length+' 条核对记录，请查看浏览器下载。')
}
function back(){
  $('#board').classList.remove('show-detail')
  $('.ticket[aria-pressed=true]')?.focus()
}
$('#queue').onclick=event=>{
  const item=event.target.closest('.ticket')
  if(item) choose(item.dataset.id,true)
}
$('#queue').onkeydown=event=>{
  if(!event.target.closest('.ticket'))return
  const index=visible.findIndex(item=>item.id===selected)
  const target={ArrowUp:Math.max(0,index-1),ArrowDown:Math.min(visible.length-1,index+1),Home:0,End:visible.length-1}
  if(Object.hasOwn(target,event.key)){
    event.preventDefault();choose(visible[target[event.key]].id,false,true)
  }else if(event.key===' '){
    event.preventDefault();if(!event.repeat) toggleMark(true)
  }else if(event.key==='Enter'){
    event.preventDefault();choose(selected,true);$('#review').focus()
  }
}
$('#sort').onclick=()=>{reversed=!reversed;refresh();notify(reversed?'按收到时间从晚到早排列':'按收到时间从早到晚排列')}
$('#search').oninput=refresh
$('#search').onkeydown=event=>{if(event.key==='ArrowDown') $('.ticket[aria-pressed=true]')?.focus()}
$('#prev').onclick=()=>move(-1)
$('#next').onclick=()=>move(1)
$('#review').onclick=()=>toggleMark()
$('#export').onclick=$('#exportSmall').onclick=exportLog
$('.back').onclick=back
all('[data-filter]').forEach(el=>el.onclick=event=>{event.preventDefault();setFilter(el.dataset.filter)})
all('nav a:not([data-filter])').forEach(el=>el.onclick=()=>showDrawer(false))
all('.rail-toggle').forEach(el=>el.onclick=()=>showDrawer(true))
$('.close-rail').onclick=$('#veil').onclick=()=>showDrawer(false)
$('#help').onclick=()=>$('#shortcuts').showModal()
$('#shortcuts button').onclick=()=>$('#shortcuts').close()
if(/Mac|iPhone|iPad/.test(navigator.platform)) $('#keyhint').textContent=$('#keylabel').textContent='⌘ K'
document.addEventListener('keydown',event=>{
  if($('#shortcuts').open)return
  if(drawer){
    if(event.key==='Escape')showDrawer(false)
    if(event.key==='Tab'){
      const first=$('.close-rail'),last=$('#help')
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus()}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus()}
    }
    return
  }
  if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){
    event.preventDefault()
    if(view!=='board'){location.hash='board';route()}
    $('#board').classList.remove('show-detail')
    $('#search').focus();$('#search').select()
  }
  if(event.key==='Escape'&&view==='board'){
    if(mobile.matches&&$('#board').classList.contains('show-detail'))back()
    else if($('#search').value){$('#search').value='';refresh();$('#search').focus()}
    else $('.ticket[aria-pressed=true]')?.focus()
  }
})
compact.addEventListener('change',()=>showDrawer(false))
window.addEventListener('hashchange',route)
route()

