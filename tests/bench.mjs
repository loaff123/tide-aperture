import assert from 'node:assert/strict'
import { cpus } from 'node:os'
import { report, defaults } from '../engine.mjs'
import gauges from '../gauges.json' with { type: 'json' }
const elapsed = []
for (let i = 0; i < 5; i++) {
  const t = performance.now()
  const r = report(defaults, gauges[0])
  elapsed.push(+(performance.now() - t).toFixed(2))
  assert.equal(r.start, 42)
}
const peakMiB = process.resourceUsage().maxRSS / 1024
console.log(
  JSON.stringify(
    { node: process.version, platform: process.platform, cpu: cpus()[0].model, elapsed, peakMiB },
    null,
    2,
  ),
)
assert.ok(peakMiB < 384 && Math.max(...elapsed) < 5000)
