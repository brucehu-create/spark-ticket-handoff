// Rebuild the local review page from the frozen evidence. No model or network involved.
import { readFileSync, writeFileSync } from 'node:fs'
import { renderViewer } from './src/viewer.mjs'
const file = name => new URL('evidence/' + name, import.meta.url)
const trace = JSON.parse(readFileSync(file('trace.json'), 'utf8'))
writeFileSync(file('handoff.html'), renderViewer(trace))
console.log('Offline page regenerated from batch', trace.run)
