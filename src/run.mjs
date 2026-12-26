// ShiftProof 1.0.0 · a deliberately small host for official SparkACEHarness modules.
import { readFileSync, writeFileSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import http from 'node:http'
import net from 'node:net'
import { strict as assert } from 'node:assert'
import { system, schema, userContent, review, parse, toCSV } from './policy.mjs'
import { renderViewer } from './viewer.mjs'

const [core, out, cpuPort] = process.argv.slice(2)
const key = readFileSync(0, 'ascii')
assert.match(key, /^[a-f0-9]{64}$/)
const local = '127.0.0.1'
const allowed = new Set([Number(cpuPort)])
const connect = net.Socket.prototype.connect
net.Socket.prototype.connect = function(...args) {
  const first = Array.isArray(args[0]) ? args[0][0] : args[0]
  const endpoint = typeof first === 'object' ? first : {port:first,host:args[1]}
  if (endpoint.host !== local || !allowed.has(Number(endpoint.port)) || endpoint.path) throw Error('Non-local connection denied')
  return connect.apply(this, args)
}
const listen = net.Server.prototype.listen
net.Server.prototype.listen = function(port, host, ...rest) {
  if (port !== 0 || host !== local) throw Error('Only ephemeral loopback allowed')
  return listen.call(this, port, host, ...rest)
}

const official = part => import(pathToFileURL(join(core, 'src', part)).href)
const { createEdgeModelGateway } = await official('model/edge-model-gateway.js')
const { registerArtifactTool } = await official('extension/artifact-tool.js')
const { registerDeliveryGate } = await official('extension/delivery-gate.js')
const { deliverableProblem } = await official('policy/delivery-check.js')
const sha = data => createHash('sha256').update(data).digest('hex')
const file = name => readFileSync(new URL('../' + name, import.meta.url))
const model = 'XHToken/Spark-X2.6-1.7B-GGUF'
const revision = '547ea7e236a6021ff027eab8e393f1bc38b6de81'
const harness = '241b2d51e9c5c8c6a12287e90ab6e1eddf0f18a6'
const sampling = {temperature:0,topK:1}
const params = {model:'Spark-X2.6-1.7B-Q4_K_M', max_tokens:192, seed:42, stream:false,
  reasoning_effort:'none', response_format:{type:'json_schema',json_schema:{name:'ticket',strict:true,schema}}}
const queue = JSON.parse(file('example/queue.json'))
const manifest = Object.fromEntries(['ACCEPTANCE.md','example/queue.json','example/expected.json','src/policy.mjs'].map(name=>[name,sha(file(name))]))
assert.equal(queue.length, 6)
assert.equal(new Set(queue.map(ticket => ticket.id)).size, queue.length)
const started = new Date().toISOString()
const run = sha(JSON.stringify({started,manifest,harness,revision})).slice(0,12)
const events = new Map(), tools = new Map()
const host = {
  on(name, handler) { events.set(name, handler) },
  registerTool(tool) { tools.set(tool.name, tool) },
  getActiveTools() { return [...tools.keys()] }
}
const emit = (name, payload) => events.get(name)(payload)
registerArtifactTool(host, {cwd:()=>out})
registerDeliveryGate(host, {cwd:()=>out})
emit('input', {text:'交接以下工单，生成 handoff.csv，保留原文，标出需追问的工单。\n' + JSON.stringify(queue)})

function ask(gateway, ticket) {
  const payload = JSON.stringify({...params,messages:[
    {role:'system',content:system}, {role:'user',content:userContent(ticket)}
  ]})
  const target = new URL(gateway.profile.baseUrl + '/chat/completions')
  assert.equal(target.hostname, local)
  allowed.add(Number(target.port))
  const begin = performance.now()
  return new Promise((resolve, reject) => {
    const request = http.request(target, {method:'POST', agent:false, signal:AbortSignal.timeout(55000),
      headers:{'content-type':'application/json','content-length':Buffer.byteLength(payload),
        authorization:'Bearer ' + gateway.providerKey}}, response => {
      let body = ''
      response.setEncoding('utf8')
      response.on('error', reject)
      response.on('data', chunk => {
        body += chunk
        if (body.length > 65536) response.destroy(Error('oversize response'))
      })
      response.on('end', () => {
        try {
          if (response.statusCode !== 200) throw Error('Local inference returned HTTP ' + response.statusCode)
          const reply = JSON.parse(body)
          const choice = reply.choices[0]
          const raw = choice.message.content
          assert.equal(reply.model, params.model)
          assert.equal(typeof raw, 'string')
          assert(raw.trim() && reply.usage.completion_tokens > 0)
          resolve({raw,ms:Math.round(performance.now()-begin),finish:choice.finish_reason,
            usage:{prompt:reply.usage.prompt_tokens,completion:reply.usage.completion_tokens},
            serverModel:reply.model,requestHash:sha(payload)})
        } catch (error) { reject(error) }
      })
    })
    request.once('error', reject)
    request.end(payload)
  })
}

const gateway = await createEdgeModelGateway({profile:{baseUrl:'http://127.0.0.1:' + cpuPort + '/v1'},key,sampling})
const responses = []
try {
  for (const ticket of queue) {
    const response = await ask(gateway, ticket)
    responses.push(response)
    console.log(run, ticket.id, response.ms, response.raw)
  }
} finally { await gateway.close() }

// The frozen comparison file does not participate in classification or fallback.
const expected = JSON.parse(file('example/expected.json'))
const rows = queue.map((ticket,index) => {
  const response = responses[index]
  const final = review(ticket, response)
  const target = expected[ticket.id].priority
  return {...ticket,...response,...final,expected:target,match:target===final.priority}
})
const aligned = key => rows.filter(row=>parse(row.raw)[key] === expected[row.id][key]).length
const matches = rows.filter(row=>row.match).length
const level = id => rows.find(row=>row.id===id).priority
const artifact = tools.get('artifact')
const csv = join(out,'handoff.csv')
const attempts = []
async function publish(toolCallId) {
  const call = {toolName:artifact.name,toolCallId,args:{paths:['handoff.csv']}}
  emit('tool_execution_start',call)
  const result = await artifact.execute(toolCallId,call.args)
  emit('tool_execution_end',{...call,result,isError:false})
  const gate = emit('agent_before_settle',{entries:[],outcome:'completed'})
  const message = gate?.entries.at(-1).content ?? null
  const entry = {...call,...result.details,correction:message,continue:gate?.continue === true}
  attempts.push(entry)
  console.log(JSON.stringify(entry))
  return entry
}

// Inject the fault into an empty, per-run workspace. Fail closed if it escapes.
writeFileSync(csv,'',{flag:'wx'})
const empty = await publish('fault-empty')
assert(empty.continue && empty.published[0].size === 0)
assert.match(empty.correction,/handoff\.csv is empty/)
const content = toCSV(rows)
writeFileSync(csv,content)
const repaired = await publish('retry-same-rows')
assert(!repaired.continue && repaired.correction === null)
assert.equal(deliverableProblem(csv), null)
const sha256 = sha(readFileSync(csv))
const gate = {tool:artifact.name,rejected:empty.correction,published:repaired.published,sha256,attempts}
const checks = [
  {name:'原文可追溯',pass:rows.every(row=>row.quote ? row.text.includes(row.quote) : row.priority==='HOLD'),
    detail:rows.filter(row=>row.quote).length + ' / 6 有逐字引文，缺失时须转人工'},
  {name:'优先级和分类',pass:matches>=5,detail:'模型分级 ' + aligned('priority') + '/6，分类 ' + aligned('category') + '/6，交付分级 ' + matches + '/6'},
  {name:'阻断与催促',pass:level('Q-02')==='P1' && ['Q-01','Q-05'].every(id=>level(id)!=='P1'),
    detail:'核对全员停摆、催促咨询与恢复事件'},
  {name:'缺少影响范围',pass:level('Q-04')==='HOLD',detail:'Q-04 留给下一班追问'},
  {name:'文件交付',pass:sha256===sha(content) && statSync(csv).size===repaired.published[0].size,
    detail:'拦截空文件，修复后读回校验摘要'}
]
const trace = {run,started,manifest,model,revision,harness,runtime:'Windows x64 · llama.cpp b13718 CPU · Node ' + process.version,
  host:'ShiftProof 1.0.0',sampling,params,rows,gate,checks}
writeFileSync(join(out,'trace.json'), JSON.stringify(trace,null,2)+'\n',{flag:'wx'})
writeFileSync(join(out,'handoff.html'),renderViewer(trace),{flag:'wx'})
console.log('Run',run,'CSV',sha256, 'Aligned',matches, 'of',rows.length)
assert(checks.every(check=>check.pass),'Acceptance failure. Inspect trace.json. Do not hand off.')
