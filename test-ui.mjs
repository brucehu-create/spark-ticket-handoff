// Optional Windows test. Use a trusted local Chrome executable and a separate scratch directory.
// Instrument a private copy only. Browser clicks are synthetic and never sign the source data.
import {readFileSync,writeFileSync,mkdtempSync,realpathSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {join,basename} from 'node:path'
import {pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const [browser, scratch] = process.argv.slice(2)
assert(browser && scratch && basename(browser).toLowerCase()==='chrome.exe','Supply Chrome and an existing test directory')
const work=mkdtempSync(join(realpathSync(scratch),'desk-test-'))
const original=readFileSync(new URL('evidence/handoff.html',import.meta.url),'utf8')
const env={SystemRoot:process.env.SystemRoot,WINDIR:process.env.WINDIR,SystemDrive:process.env.SystemDrive,
  PATH:join(process.env.SystemRoot,'System32'),USERPROFILE:work,HOME:work,APPDATA:work,LOCALAPPDATA:work,TEMP:work,TMP:work}
async function probe(){
  let tests=0
  const check=(condition,label)=>{if(!condition)throw Error(label); tests++}
  const one=selector=>document.querySelector(selector)
  const many=selector=>Array.from(document.querySelectorAll(selector))
  const click=selector=>one(selector).click()
  const key=(target,key,ctrlKey=false)=>target.dispatchEvent(new KeyboardEvent('keydown',{key,ctrlKey,bubbles:true,cancelable:true}))
  const original=JSON.parse(one('#snapshot').textContent)
  const shown=()=>many('.ticket').map(item=>item.dataset.id).join(',')
  const chosen=()=>one('.ticket[aria-pressed="true"]')?.dataset.id
  const clean=()=>one('#reviewed').textContent==='已核对 0 / 6' && one('#export').disabled && !one('.completed')
  const narrow=innerWidth<=760
  const wait=()=>new Promise(resolve=>setTimeout(resolve,30))
  const checkWidth=label=>{
    for(const el of many('main,#app,#rail,.pane,.toolbar,#queue,#reader,#page,.chapter-body,.records,article,pre,.sheet,.meta,.heading,.action,.file,.check,.checks,.decision,.progress')){
      if(el.clientWidth)check(el.scrollWidth<=el.clientWidth+2,label+' overflow '+el.className+' '+el.id)
    }
  }
  const filter=async name=>{
    if(innerWidth<=1040) click('#board .rail-toggle')
    click('[data-filter="'+name+'"]')
    await wait()
  }
  const goto=async name=>{
    parent.postMessage({stage:name,width:innerWidth},'*')
    if(innerWidth<=1040)click((one('#board').hidden?'#record':'#board')+' .rail-toggle')
    click('nav a[href="#'+name+'"]')
    await wait()
    check(!!one('.chapter-body.'+name),'route '+name)
    checkWidth(name)
    one('#page').scrollTop=one('#page').scrollHeight
    check(one('#page').scrollTop+one('#page').clientHeight>=one('#page').scrollHeight-2,'scroll '+name)
    one('#page').scrollTop=0
  }
  try{
    check(clean() && shown().split(',').length===6 && chosen()==='Q-04','default')
    checkWidth('default')
    if(innerWidth<=1040){
      click('#board .rail-toggle')
      check(one('#workspace').inert && !one('#rail').inert && document.activeElement===one('.close-rail'),'drawer')
      key(one('.close-rail'),'Escape')
      check(!one('#workspace').inert && one('#rail').inert,'dismiss')
    }
    for(const button of many('button,a,summary'))check((button.textContent.trim()||button.getAttribute('aria-label')),'accessible control')
    for(const row of original.rows){
      click('[data-id="'+row.id+'"]')
      check(one('.message p').textContent===row.text && one('.message mark').textContent===row.quote,'quote '+row.id)
      check(one('.legend').textContent.includes('模型引文'),'legend')
      check(one('.action p').textContent===row.action,'next action')
      click('.evidence summary')
      check(one('.evidence').open && one('.evidence pre').textContent===row.raw,'raw detail')
      checkWidth('open '+row.id)
      if(narrow)click('.back')
    }
    const search=one('#search')
    key(document.body,'k',true)
    check(document.activeElement===search,'keyboard search')
    search.value='版本冲突';search.dispatchEvent(new Event('input'))
    check(shown()==='Q-06','search')
    search.value='absent__123';search.dispatchEvent(new Event('input'))
    check(!shown() && one('#review').disabled && !!one('#reset'),'empty')
    click('#reset');await wait()
    click('#sort');check(shown().startsWith('Q-06'),'reverse')
    click('#sort')
    for(const priority of ['P1','P2','P3','HOLD']){
      await filter(priority)
      check(shown()===original.rows.filter(row=>row.priority===priority).map(row=>row.id).join(','),'filter '+priority)
    }
    await filter('all')
    const active=()=>one('.ticket[aria-pressed="true"]')
    active().focus()
    for(const [name,id] of [['Home','Q-01'],['End','Q-06'],['ArrowUp','Q-05'],['ArrowDown','Q-06'],['ArrowUp','Q-05'],['ArrowUp','Q-04']]){
      key(active(),name)
      check(chosen()===id && document.activeElement===active(),'keyboard '+name)
    }
    key(active(),' ')
    check(one('#reviewed').textContent==='已核对 1 / 6' && one('.completed') && !one('#export').disabled,'mark')
    await filter('open');check(!shown().includes('Q-04') && shown().split(',').length===5,'open')
    await filter('done');check(shown()==='Q-04','done')
    key(active(),'Enter')
    check(document.activeElement===one('#review') && one('#review').getAttribute('aria-pressed')==='true','enter')
    checkWidth('reviewed')
    let payload,filename
    const createURL=URL.createObjectURL
    URL.createObjectURL=blob=>{payload=blob;return createURL.call(URL,blob)}
    const clickAnchor=HTMLAnchorElement.prototype.click
    HTMLAnchorElement.prototype.click=function(){filename=this.download}
    click('#export')
    HTMLAnchorElement.prototype.click=clickAnchor
    URL.createObjectURL=createURL
    check(one('#status').textContent.includes('已请求导出'),'export status')
    const record=JSON.parse(await payload.text())
    check(filename==='shiftproof-'+original.run+'.json' && record.csvSha256===original.gate.sha256,'export digest')
    check(record.rows.length===6 && record.rows.filter(row=>row.reviewed).length===1 &&
      record.rows[3].reviewed && record.rows[3].priority==='HOLD','review never clears HOLD')
    if(narrow)click('.back')
    await goto('input')
    check(many('.source').every((item,index)=>item.textContent===original.rows[index].text),'sources')
    await goto('spark')
    check(many('.raw').length===6 && many('.raw').every((item,index)=>item.textContent===original.rows[index].raw),'raw')
    click('.spark article summary');click('.spark .evidence summary');checkWidth('spark expanded')
    await goto('gate')
    check(one('.flow pre').textContent===original.gate.rejected && one('.fingerprint code').textContent===original.gate.sha256,'receipts')
    click('.gate .evidence summary');checkWidth('gate expanded')
    await goto('check')
    check(many('.check article').length===6 && many('.verdict.diff').length===1,'comparison')
    check(one('.chapter>span').textContent.includes('1 / 6'),'state preserved')
    one('.check article:nth-child(5) a').click()
    await wait()
    parent.postMessage({stage:'detail',width:innerWidth},'*')
    check(chosen()==='Q-04' && !one('#board').hidden,'deep link')
    click('#review')
    check(clean(),'undo')
    if(narrow)click('.back')
    await filter('done');check(!!one('#reset') && !shown(),'done empty')
    click('#reset');await wait()
    check(shown().split(',').length===6 && clean(),'reset')
    if(innerWidth<=1040)click('#board .rail-toggle')
    click('#help');check(one('#shortcuts').open,'help')
    click('#shortcuts button');check(!one('#shortcuts').open,'dismiss help')
    parent.postMessage({stage:'finished',width:innerWidth},'*')
    parent.postMessage({width:innerWidth,tests,pass:true},'*')
  }catch(error){parent.postMessage({width:innerWidth,tests,pass:false,error:error.message},'*')}
}
const script='('+probe.toString()+')()'
const hash=createHash('sha256').update(script).digest('base64')
const fixture=join(work,'fixture.html')
writeFileSync(fixture,original.replace("script-src ","script-src 'sha256-"+hash+"' ").replace('</body>','<script>'+script+'</script></body>'))
const widths=[320,390,760,768,1024,1060,1280,1440]
const wrapper=join(work,'test.html')
writeFileSync(wrapper,`<!doctype html><meta charset="utf-8"><body><script>
const results=[]
addEventListener('message',event=>{if(event.data.stage){document.body.dataset['stage'+event.data.width]=event.data.stage;return};results.push(event.data); if(results.length===${widths.length}){
  document.body.textContent=JSON.stringify(results)
}})
</script>${widths.map(width=>`<iframe width="${width}" height="844" src="${pathToFileURL(fixture).href}#board"></iframe>`).join('')}</body>`)
const result=spawnSync(realpathSync(browser),['--headless=new','--no-first-run','--no-default-browser-check',
  '--disable-component-update','--disable-gpu','--disable-background-networking','--disable-extensions','--disable-default-apps',
  '--disable-sync','--disable-breakpad','--disable-crash-reporter','--proxy-server=http://127.0.0.1:1',
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--user-data-dir='+join(work,'Profile'),
  '--disk-cache-dir='+join(work,'webcache'),'--crash-dumps-dir='+work,'--disable-background-timer-throttling','--disable-renderer-backgrounding','--virtual-time-budget=30000',
  '--window-size=1550,900','--hide-scrollbars','--dump-dom',pathToFileURL(wrapper).href],
  {cwd:work,env,windowsHide:true,encoding:'utf8',timeout:35000})
assert.equal(result.status,0)
const body=result.stdout.match(/<body[^>]*>(.*)<\/body>/s)?.[1]
assert(body?.startsWith('['),'Browser did not finish checks')
const results=JSON.parse(body).sort((a,b)=>a.width-b.width)
console.table(results)
assert.deepEqual(results.map(row=>row.width),widths)
assert(results.every(row=>row.pass),'Browser checks failed')

