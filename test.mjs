// Offline replay and explicit negative controls. None of these are inference calls.
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { review, toCSV, system, userContent } from './src/policy.mjs'
import { renderViewer } from './src/viewer.mjs'
const read = name => readFileSync(new URL(name, import.meta.url))
const trace = JSON.parse(read('evidence/trace.json'))
const queue = JSON.parse(read('example/queue.json'))
const sha = content => createHash('sha256').update(content).digest('hex')
const actual = trace.rows.map((row,index) => {
  const ticket = queue[index]
  const request = {...trace.params,messages:[{role:'system',content:system},{role:'user',content:userContent(ticket)}]}
  assert.equal(sha(JSON.stringify(request)), row.requestHash)
  const reviewed = review(ticket,row)
  for (const field of Object.keys(reviewed)) assert.equal(reviewed[field],row[field])
  return {...ticket,...reviewed}
})
assert.equal(toCSV(actual),read('evidence/handoff.csv').toString())
assert.equal(renderViewer(trace),read('evidence/handoff.html').toString())
assert.equal(trace.gate.sha256,sha(read('evidence/handoff.csv')))
console.log('PASS | six request hashes and decisions | byte-identical CSV + HTML')

// Mutations of Q-02 exercise the rules independently of the demonstration's mistakes.
const incident = queue[1], output = trace.rows[1]
const altered = fields => ({...output,raw:JSON.stringify({...JSON.parse(output.raw),...fields})})
for (const bad of [altered({quote:'unsupported evidence'}), altered({action:'=1+1'}),
  altered({priority:'P9'}),{...output,raw:'{'},{...output,finish:'length'}]) {
  assert.equal(review(incident,bad).priority,'HOLD')
}
assert.equal(review({...incident,scope:'未知'},output).priority,'HOLD')
assert.throws(()=>toCSV([{...actual[0],text:'  =1+1'}]),/Unsafe/)
const fragment = '<script>UNTRUSTED</script>'
const page = renderViewer({...trace,rows:[{...trace.rows[0],text:fragment,raw:fragment}]})
assert(!page.includes(fragment) && page.includes('\\u003cscript\\u003eUNTRUSTED\\u003c/script\\u003e'))
console.log('PASS | six HOLD controls | spreadsheet formula rejection | HTML escaping')
