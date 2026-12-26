// Build a single-file, network-free review desk. No model output is interpolated into JS.
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char])

function source(row) {
  const at = row.quote ? row.text.indexOf(row.quote) : -1
  if (at < 0) return escape(row.text)
  return escape(row.text.slice(0, at)) + '<mark>' + escape(row.quote) + '</mark>' +
    escape(row.text.slice(at + row.quote.length))
}

function priority(value) {
  const style = ['P1','P2','P3','HOLD'].includes(value) ? value : 'neutral'
  return `<span class="badge ${style}">${escape(value)}</span>`
}

function table(head, body, style = '') {
  return `<div class="grid ${style}"><table><thead><tr>${head.map(([name, width]) =>
    `<th style="width:${width}%">${name}</th>`).join('')}</tr></thead><tbody>${body.join('')}</tbody></table></div>`
}

export function renderViewer(data) {
  const {rows, gate, checks} = data
  const size = rows.length
  const total = level => rows.filter(row => row.priority === level).length
  const ticket = row => `<td><b class="mono">${escape(row.id)}</b><small class="mono">${escape(row.time)}</small></td>`
  const pages = [['input','原始队列'], ['spark','本地推理'], ['gate','交付检查'], ['board','交接清单'], ['check','结果复核']]
  const nav = pages.map(([key, label], index) =>
    `<a href="#${key}"><b>0${index+1}</b>${label}</a>`).join('')
  const filters = [['','全部'],['P1','P1'],['P2','P2'],['P3','P3'],['HOLD','转人工'],['open','待核']]
    .map(([key,label]) => `<button data-filter="${key}" aria-pressed="${!key}">${label}
      <span ${key === 'open' ? 'id="pending"' : ''}>${key && key !== 'open' ? total(key) : size}</span></button>`).join('')
  const shares = rows.reduce((sum,row) => sum + row.ms, 0)
  const accepted = checks.filter(check => check.pass).length
  return `<!doctype html>
<html lang="zh-CN"><head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'none'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>接班线 · ShiftProof · ${escape(data.run)}</title>
<style>${styles}</style></head><body>
<header><div class="wrap bar">
  <div class="brand">
    <svg width="37" height="37" viewBox="0 0 38 38" fill="none" aria-hidden="true">
      <rect width="38" height="38" rx="9" fill="#075d58"/>
      <path d="M6 13H22L18 9M32 25H16L20 29" stroke="white" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M8 25H11L27 13H30" stroke="#7ee2c6" stroke-width="2.5"/>
    </svg>接班线 <span>ShiftProof</span>
  </div>
  <div class="stamp"><i></i> 本地运行 <span>合成工单</span><span>批次 <b class="mono" id="run">${escape(data.run)}</b></span></div>
</div></header>
<div class="tabs"><nav class="wrap">${nav}</nav></div>
<main class="wrap">
<section id="input" hidden>
  <div class="head"><div><h1>原始工单队列</h1><p>接班前先核对影响范围和原始描述。保留缺失信息，方便追问。</p></div>
  <div class="count">工单 <strong>${size}</strong> 范围未知 <strong>${rows.filter(row=>row.scope === '未知').length}</strong></div></div>
  ${table([['工单',13],['收到时间',14],['影响范围',15],['用户原话',58]],rows.map(row => `
  <tr><td><b class="mono">${escape(row.id)}</b></td><td class="mono">${escape(row.time)}</td>
  <td>${row.scope === '未知' ? '<span class="badge HOLD">未知</span>' : escape(row.scope)}</td><td>${escape(row.text)}</td></tr>`),'inbox')}
</section>
<section id="spark" hidden>
  <div class="head"><div><h1>Spark 原始响应</h1>
    <p>${escape(data.model)} · <code>${escape(data.revision.slice(0,12))}</code></p></div>
    <div class="count">逐条耗时合计 <strong>${(shares/1000).toFixed(2)} s</strong></div></div>
  ${table([['工单',9],['模型返回的正文 · 原样显示',80],['耗时',11]],rows.map(row => `
  <tr>${ticket(row)}<td><code class="raw">${escape(row.raw)}</code></td>
  <td class="mono">${escape(row.ms)} ms</td></tr>`),'spark')}
  <p class="note">此处保留模型原文。交接清单中的转人工标记和复核理由由本地规则决定。</p>
</section>
<section id="gate" hidden>
  <div class="head"><div><h1>交付前的文件检查</h1><p>SparkACEHarness · <code>${escape(data.harness)}</code></p></div></div>
  <div class="pair">
    <article class="warn"><div class="eyebrow">01 &nbsp; / &nbsp; 故障测试</div><h2>异常文件被拦截</h2>
      <p>保留磁盘检查返回的错误信息，定位未通过的文件。</p><pre>${escape(gate.rejected)}</pre></article>
    <article><div class="eyebrow">02 &nbsp; / &nbsp; 正式交付</div><h2>核对工具返回的文件</h2>
      <p>本地调用 <code>${escape(gate.tool)}</code></p>
      ${gate.published.map(file => `<div class="file"><b class="mono">${escape(file.path)}</b><code>${escape(file.size)} bytes</code></div>`).join('')}
    </article>
  </div>
  <div class="digest"><b>CSV · SHA-256</b><code>${escape(gate.sha256)}</code></div>
  <p class="note">工具记录用于核对文件名和大小。打开「结果复核」可逐条对照工单及预设优先级。</p>
</section>
<section id="board">
  <div class="head"><div><h1>交接清单</h1><p>核对原话与建议，逐条勾选。转人工的工单须补充信息，勾选不会解除转交。</p></div>
  <button id="export" class="primary" disabled><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M8 1v9m-4-4 4 4 4-4M2 10v4h12v-4"/></svg>导出核对记录</button></div>
  <div class="tools"><div class="filters">${filters}</div><div class="meter">人工已核 <b id="reviewed">0 / ${size}</b><progress value="0" max="${size}"></progress></div></div>
  ${table([['工单',9],['优先级',9],['分类',10],['影响范围',9],['原话与证据',33],['下一步建议',24],['已核',6]],rows.map(row=>`
  <tr data-priority="${escape(row.priority)}">${ticket(row)}
    <td>${priority(row.priority)}</td><td>${escape(row.category)}</td><td>${escape(row.scope)}</td>
    <td>${source(row)}</td><td>${escape(row.action)}${row.reason ? `<small class="reason">${escape(row.reason)}</small>` : ''}</td>
    <td><input type="checkbox" aria-label="已核对 ${escape(row.id)}" autocomplete="off"></td></tr>`),'board')}
  <p id="empty" hidden>该筛选条件下没有工单。</p>
  <p class="note"><mark>高亮</mark> 标出与原文一致的证据片段。核对进度仅在当前页面保留，离开前请导出。</p>
  <div role="status" id="status"></div>
</section>
<section id="check" hidden>
  <div class="head"><div><h1>交付结果复核</h1>
    <p>预设优先级与交付值逐条对照。自动检查无法代替人工签收。</p></div>
    <div class="count">逐条一致 <strong>${rows.filter(row=>row.match).length} / ${size}</strong></div></div>
  <div class="compare">
    ${table([['工单',13],['原话与证据',48],['预设',13],['交付',13],['对照',13]],rows.map(row=>`
    <tr>${ticket(row)}<td>${source(row)}</td><td>${priority(row.expected)}</td><td>${priority(row.priority)}</td>
    <td>${row.match ? '<b class="ok">一致</b>' : '<b class="bad">有差异</b>'}</td></tr>`))}
    <aside><h2>自动检查 <span>${accepted} / ${checks.length}</span></h2>
      ${checks.map(item=>`<div class="test"><b class="${item.pass ? 'ok':'bad'}">${item.pass ? '✓':'×'} &nbsp;${escape(item.name)}</b><small>${escape(item.detail)}</small></div>`).join('')}
      <p class="review" id="manual">人工未签收</p>
    </aside>
  </div>
</section>
</main>
<footer class="wrap"><span>${escape(data.runtime)}</span><span>SparkACEHarness · <code>${escape(data.harness.slice(0,12))}</code></span></footer>
<script>(${activate.toString()})()</script></body></html>`
}

function activate() {
  const find = selector => document.querySelector(selector)
  const tabs = Array.from(document.querySelectorAll('nav a'))
  function navigate() {
    const target = tabs.find(tab => tab.hash === location.hash)?.hash || '#board'
    for (const tab of tabs) {
      const selected = tab.hash === target
      find(tab.hash).hidden = !selected
      if (selected) tab.setAttribute('aria-current', 'page')
      else tab.removeAttribute('aria-current')
    }
    find('nav a[aria-current]').scrollIntoView({inline:'nearest',block:'nearest'})
    window.scrollTo(0,0)
  }
  window.addEventListener('hashchange', navigate)
  navigate()

  const filters = Array.from(document.querySelectorAll('[data-filter]'))
  const rows = Array.from(document.querySelectorAll('tr[data-priority]'))
  const reviewed = row => row.querySelector('input').checked
  let filter = ''
  function update() {
    const done = rows.filter(reviewed).length
    for (const row of rows) {
      row.hidden = filter === 'open' ? reviewed(row) : Boolean(filter && row.dataset.priority !== filter)
    }
    for (const button of filters) button.setAttribute('aria-pressed', String(button.dataset.filter === filter))
    find('#empty').hidden = rows.some(row => !row.hidden)
    find('#pending').textContent = rows.length - done
    find('#reviewed').textContent = done + ' / ' + rows.length
    find('#manual').textContent = done ? '人工已核 ' + done + ' / ' + rows.length + ' · 尚未签收' : '人工未签收'
    find('#export').disabled = !done
    find('progress').value = done
    find('#status').textContent = ''
  }
  for (const button of filters) button.onclick = () => { filter = button.dataset.filter; update() }
  find('#board table').addEventListener('change', update)
  update()
  find('#export').onclick = () => {
    const record = {
      run: find('#run').textContent, exportedAt: new Date().toISOString(),
      csvSha256: find('.digest code').textContent,
      rows: rows.map(row => ({id:row.querySelector('b').textContent, priority:row.dataset.priority, reviewed:reviewed(row)}))
    }
    const file = new Blob([JSON.stringify(record, null, 2)], {type:'application/json'})
    const link = document.createElement('a')
    link.download = 'shiftproof-' + record.run.replace(/[^a-z0-9]/gi,'') + '.json'
    link.href = URL.createObjectURL(file)
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 10000)
    find('#status').textContent = '已请求下载核对记录。请检查本地文件，记录包含全部工单的勾选状态。'
  }
}

const styles = `
*{box-sizing:border-box}
[hidden]{display:none!important}
:root{--ink:#162f32;--teal:#075d58;--muted:#556e70;--line:#d8e4e3}
body{margin:0;background:#fff;color:var(--ink);font:15px/1.55 "Microsoft YaHei",Arial,sans-serif}
.wrap{width:92%;max-width:1320px;margin:auto}
.bar,.brand,.stamp,nav,nav a,.head,.count,.tools,.filters,.meter,.primary,.file,.digest,footer{display:flex;align-items:center}
.bar,.head,.tools,.file,footer{justify-content:space-between}
.bar{height:73px}
.brand{gap:10px;font-size:21px;font-weight:700}
.brand span{font:600 19px Arial;color:var(--teal);letter-spacing:-.6px}
.stamp{gap:12px;color:var(--teal);font-size:13px}
.stamp i{width:8px;height:8px;border-radius:50%;background:#138871;box-shadow:0 0 0 4px #e1f4ee}
.stamp span{border-left:1px solid var(--line);padding-left:13px;color:var(--muted)}
.tabs{background:#f5f8f8;border-block:1px solid var(--line)}
nav{gap:32px;overflow:auto}
nav a{text-decoration:none;color:var(--muted);padding:14px 4px 12px;gap:9px;white-space:nowrap;border-bottom:3px solid transparent}
nav b,.mono,code,pre,.count strong{font-family:Consolas,"Microsoft YaHei",monospace}
nav b{font-size:13px;color:#688486}
nav a[aria-current],nav a:hover{color:var(--teal);border-color:var(--teal);font-weight:700}
nav a[aria-current] b{color:var(--teal)}
.head{gap:15px;margin:26px 0 20px}
h1,h2,p,pre{margin:0}
h1{font-size:27px;letter-spacing:-.6px;line-height:1.4}
p{color:var(--muted);font-size:14px;margin-top:6px;overflow-wrap:anywhere}
.count{gap:12px;color:var(--muted);font-size:14px}
.count strong{font-size:26px;color:var(--teal);margin-right:6px}
.tools{margin-bottom:14px;gap:12px;flex-wrap:wrap}
button,input{cursor:pointer}
button{font:inherit;font-size:14px;border:1px solid var(--line);padding:7px 13px;border-radius:6px;color:#385456;background:white}
.filters{gap:7px;flex-wrap:wrap}
.filters span{font:600 14px Consolas,monospace;margin-left:4px}
button:hover{background:#eff8f5}
button[aria-pressed=true],.primary{background:var(--teal);border-color:var(--teal);color:#fff}
.primary{padding:10px 15px;gap:8px}
.primary:disabled{cursor:default;background:#e4efed;border-color:#c9dedb;color:#406967}
.primary:enabled:hover{background:#064742}
.meter{gap:10px;font-size:14px;color:var(--muted)}
progress{width:104px;height:9px;accent-color:var(--teal)}
.grid{border:1px solid var(--line);border-radius:8px;overflow:auto}
table{width:100%;table-layout:fixed;border-collapse:collapse;min-width:700px;text-align:left;overflow-wrap:anywhere}
.board table,.spark table{min-width:1020px}
th,td{padding:11px 15px}
th{background:#eff5f4;color:#3f5e5f;font-size:13px}
td{border-top:1px solid var(--line);line-height:1.55;height:70px}
.inbox td{height:75px}
small{display:block;font-size:13px;color:var(--muted);margin-top:2px}
.mono{font-variant-numeric:tabular-nums}
.raw{display:block;font-size:14px;white-space:pre-wrap;word-break:break-word;color:#1e4e54}
mark{background:#cff1e6;color:#044b43;border-radius:2px}
.badge{display:inline-block;padding:3px 8px;min-width:40px;text-align:center;border-radius:4px;font:700 14px/1.35 Consolas,"Microsoft YaHei",monospace}
.P1{color:#b3361b;background:#ffebe4}
.HOLD{color:#934605;background:#ffebcb}
.P2{color:#244d84;background:#e7effc}
.P3{color:#276256;background:#e4f3ee}
[data-priority=HOLD]{background:#fffaf0}
[data-priority=HOLD] td:first-child{box-shadow:inset 3px 0 #e08a25}
[data-priority=P1] td:first-child{box-shadow:inset 3px 0 #d4512c}
tbody tr:hover{background:#f4f9f8}
.reason,.bad{color:#a64219}
.ok,#status{color:var(--teal)}
.board :is(th,td):last-child{text-align:center}
input{width:19px;height:19px;accent-color:var(--teal);margin:0;vertical-align:middle}
.note,#status{margin-top:13px;font-size:13px}
#empty{padding:14px;text-align:center}
.pair,.compare{display:grid;grid-template-columns:1fr 1fr;gap:22px;align-items:start}
article,aside{border:1px solid var(--line);border-radius:8px;overflow-wrap:anywhere}
article{padding:26px;border-top:4px solid var(--teal);min-width:0;align-self:stretch}
article.warn{border-top-color:#cd542d}
.eyebrow{font-weight:bold;color:var(--teal);font-size:14px;margin-bottom:14px}
.warn .eyebrow{color:#ae401f}
h2{font-size:19px}
article p{margin-bottom:22px}
pre{white-space:pre-wrap;color:#95390f;background:#fff3eb;padding:16px;border-radius:5px}
.file{gap:12px;border-top:1px solid var(--line);padding:14px 0}
.file code{white-space:nowrap}
.digest{gap:22px;margin-top:20px;padding:17px 22px;background:#eff6f5;color:var(--teal);overflow-wrap:anywhere}
.compare{grid-template-columns:minmax(0,2.2fr) minmax(0,1fr)}
aside{padding:15px 20px}
aside h2{font-size:17px;margin-bottom:10px}
aside h2 span{float:right;color:var(--teal)}
.test{border-top:1px solid var(--line);padding:8px 0;font-size:14px}
.review{background:#fff4e0;padding:9px 12px;color:#88420d}
footer.wrap{margin-top:24px;padding:15px 0;border-top:1px solid var(--line);font-size:13px;color:var(--muted);gap:12px;flex-wrap:wrap}
@media(max-height:880px){.bar{height:62px}.head{margin:17px 0 15px}td{height:64px;padding-block:8px}footer.wrap{margin-top:17px}}
@media(max-width:1140px){.wrap{width:95%}.compare{grid-template-columns:1fr}nav{gap:20px}}
@media(max-width:780px){
  .wrap{width:92%}.bar,.head,.digest{align-items:start;flex-direction:column;height:auto}
  .bar{padding:14px 0;gap:10px}.stamp{font-size:12px;gap:8px}.stamp span{padding-left:8px}
  .head{margin:18px 0}.count strong{font-size:21px}.pair{grid-template-columns:1fr}
  nav{gap:16px}nav a{font-size:14px;gap:5px}button{padding:6px 10px}
  .board table,.board tbody,.board tr,.board td{display:block;min-width:0;width:100%}
  .board thead{display:none}.board tr{position:relative;padding:14px;border-bottom:1px solid var(--line)}
  .board td{border:0;padding:3px 0;height:auto}.board td:nth-child(-n+4){display:inline-block;width:auto;margin-right:11px;vertical-align:middle;box-shadow:none!important}
  .board td:nth-child(6):before{content:'建议　';font-weight:bold;color:var(--teal)}
  .board td:last-child{position:absolute;top:20px;right:12px;width:auto}
  .board td:nth-child(4){margin-right:35px}.board small.mono{font-size:12px}
}
`
