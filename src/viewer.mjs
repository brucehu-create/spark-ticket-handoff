// Single-file viewer. The response snapshot stays inert and cannot terminate its script.
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const source = name => readFileSync(new URL(name, import.meta.url), 'utf8')
export function renderViewer(data) {
  if (!/^[a-f0-9]{12}$/.test(data.run)) throw Error('Invalid run ID')
  const snapshot = JSON.stringify(data).replace(/[<>&]/g, ch=>'\\u'+ch.charCodeAt(0).toString(16).padStart(4,'0'))
  const script = source('desk.js').replaceAll('\r\n','\n')
  const digest = createHash('sha256').update(script).digest('base64')
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'sha256-${digest}'; connect-src 'none'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>接班线 · ShiftProof</title>
<style>${source('desk.css')}</style>
</head>
<body>
<div id="app">
  <aside id="rail" aria-label="工作区">
    <header class="brand">
      <svg aria-hidden="true" viewBox="0 0 40 40" width="40" height="40">
        <rect width="40" height="40" rx="12" fill="#0978f2"/>
        <path d="M9 15h21l-6-6M31 25H10l6 6" stroke="#fff" stroke-linecap="round" stroke-linejoin="round" stroke-width="3" fill="none"/>
      </svg>
      <div>接班线<small>ShiftProof</small></div>
      <button data-icon="close" class="square close-rail" aria-label="关闭侧栏"></button>
    </header>
    <nav aria-label="交接工作台">
      <h2>工作台</h2>
      <a href="#board" data-filter="all" data-icon="inbox">全部工单</a>
      <button data-filter="open" data-icon="clock">待核对</button>
      <button data-filter="done" data-icon="check">已核对</button>
      <h2>优先级</h2>
      <button data-filter="P1" data-icon="high">紧急 <span>P1</span></button>
      <button data-filter="P2" data-icon="medium">一般 <span>P2</span></button>
      <button data-filter="P3" data-icon="low">低优先 <span>P3</span></button>
      <button data-filter="HOLD" data-icon="person">转人工</button>
      <h2>运行记录</h2>
      <a href="#input" data-icon="stack">原始工单</a>
      <a href="#spark" data-icon="spark">模型回复</a>
      <a href="#gate" data-icon="box">交付检查</a>
      <a href="#check" data-icon="compare">核验对照</a>
    </nav>
    <footer class="local"><span data-icon="desktop"></span><div>本地样例<code id="run">${data.run}</code></div><button class="square" data-icon="keys" id="help" aria-label="键盘快捷键" title="键盘快捷键"></button></footer>
  </aside>
  <div id="veil" hidden></div>
  <main id="workspace">
    <section id="board" aria-label="工单交接">
      <div class="pane">
        <div class="listhead">
          <div class="listtitle"><button class="square rail-toggle" data-icon="sidebar" aria-label="打开侧栏"></button>
          <h1 id="filterName">全部工单</h1><span id="count"></span>
          <button class="square" id="sort" aria-label="切换收件时间顺序" data-icon="sort"></button></div>
          <label class="search"><span data-icon="search"></span>
            <input id="search" type="search" autocomplete="off" spellcheck="false" aria-label="搜索工单" placeholder="搜索编号、原文或建议">
            <kbd id="keyhint">Ctrl K</kbd></label>
        </div>
        <div id="queue" aria-label="工单列表" role="group"></div>
        <footer class="progress"><span id="reviewed"></span><progress aria-label="核对进度"></progress><button class="textbutton" id="exportSmall" data-icon="share" aria-label="导出核对记录">导出记录</button></footer>
      </div>
      <div class="reading">
        <header class="toolbar">
          <button class="square back" data-icon="left" aria-label="返回列表"></button>
          <button class="square" id="prev" data-icon="up" aria-label="上一条工单" title="上一条"></button>
          <button class="square" id="next" data-icon="down" aria-label="下一条工单" title="下一条"></button>
          <span id="position"></span>
          <div class="space"></div>
          <button class="textbutton" id="export" data-icon="share" aria-label="导出核对记录" title="勾选后导出核对记录">导出记录</button>
          <button class="primary" id="review" aria-pressed="false"></button>
        </header>
        <div id="reader" tabindex="-1" aria-label="工单详情"></div>
      </div>
    </section>
    <section id="record" hidden aria-label="运行记录">
      <header class="toolbar"><button class="square rail-toggle" data-icon="sidebar" aria-label="打开侧栏"></button>
        <a class="textbutton" href="#board" data-icon="left">交接清单</a>
        <div class="space"></div><span class="step" id="batch"></span></header>
      <div id="page" tabindex="-1"></div>
    </section>
  </main>
</div>
<div id="status" role="status" aria-live="polite"></div>
<dialog id="shortcuts" aria-labelledby="shortcut-title">
  <button data-icon="close" class="square" aria-label="关闭快捷键提示"></button>
  <h2 id="shortcut-title">键盘快捷键</h2>
  <p>搜索工单 <kbd id="keylabel">Ctrl K</kbd></p><p>切换工单 <kbd>↑　↓</kbd></p>
  <p>首条或末条 <kbd>Home　End</kbd></p><p>列表中切换核对状态 <kbd>Space</kbd></p>
  <p>打开所选工单 <kbd>Enter</kbd></p><p>返回或清空搜索 <kbd>Esc</kbd></p>
</dialog>
<noscript>请在本地浏览器启用 JavaScript，或直接阅读同一目录下的 handoff.csv。</noscript>
<script type="application/json" id="snapshot">${snapshot}</script>
<script>${script}</script>
</body></html>`
}
