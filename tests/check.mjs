import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { factor, fit } from '../linear.mjs'
import { defaults, design, times, report, verify, replay, validateGauge } from '../engine.mjs'
import gauges from '../gauges.json' with { type: 'json' }
const digest = createHash('sha256')
  .update(readFileSync(new URL('../gauges.json', import.meta.url)))
  .digest('hex')
assert.equal(digest, 'a4d5258a4a7aceb61339fbd81e829a1874e5fe0c9368d79c6b4b651d06615857')
const gauge = gauges[0]
const small = { days: 3, horizon: 22, terms: 5, outage: true }
const d = report(small, gauge)
assert.equal(d.start, 10)
assert.equal(design({ ...small, outage: 'hourly' }).start, 19)
assert.ok(verify(d, gauge))
let rejected = 0
function reject(fn, reason) {
  assert.throws(fn, reason)
  rejected++
}
for (const changes of [
  { terms: 7 },
  { horizon: 20 },
  { days: 11 },
  { days: 3.5 },
  { outage: 1 },
  { extra: 1 },
  { terms: NaN },
])
  reject(() => design({ ...small, ...changes }), Error)
for (const [start, gap] of [
  [2, -1],
  [21, -1],
  [3, 1],
  [3, 144],
  [3, -2],
])
  reject(() => times(small, start, gap), Error)
reject(() => times({ ...small, outage: 'hourly' }, 3, 65), /gap/)
reject(() => times({ ...small, outage: false }, 3, 0), /gap/)
for (const mutate of [
  (r) => r.start++,
  (r) => (r.witness.coeff[0] += 0.1),
  (r) => (r.witness.delta[0] += 2),
  (r) => r.rows[0].risk++,
  (r) => (r.rows[1].scenarios[3].values[1] = 0),
  (r) => (r.rows[0].gap += 1e-9),
  (r) => r.rows.pop(),
  (r) => r.replays[1].rmse++,
  (r) => r.replays[2].predicted[167]++,
  (r) => (r.format = 'future'),
  (r) => (r.config.days = 4),
]) {
  const fake = structuredClone(d)
  mutate(fake)
  reject(() => verify(fake, gauge), Error)
}
const missing = structuredClone(gauge)
delete missing.mm[1445]
reject(() => validateGauge(missing), /series/)
reject(() => verify(d, gauges[1]), Error)
// Daily sampling cannot separate the intercept and a solar semidiurnal cosine.
const days = Array.from({ length: 35 }, (_, i) => i)
reject(() => factor([days.map(() => 1), days.map((t) => Math.cos(4 * Math.PI * t))]), /unresolved/)
reject(
  () =>
    factor([
      [1, 2],
      [NaN, 1],
    ]),
  /unresolved/,
)
reject(() => factor([[1], [1]]), /dimensions/)
reject(() => fit(factor([[1, 2]]), [1, NaN]), /observations/)
const full = report(defaults, gauge)
assert.equal(full.start, 42)
assert.equal(full.witness.gap, 0)
assert.equal(full.rows[38].risk.toFixed(2), '38.61')
const held = structuredClone(gauge)
held.mm.fill(0, 1440)
const replay2 = replay(defaults, 42, held)
assert.deepEqual(replay2.beta, full.replays[1].beta)
assert.notEqual(replay2.rmse, full.replays[1].rmse)
assert.equal(times(defaults, 56).at(-1), 1439)
const g = times(defaults, 42, 96)
assert.equal(g.length, 180)
assert.equal(g[96], 42 * 24 + 12)
console.log({ rejected, holdoutLeakage: false, alignedDay: 10, hourlyDay: 19 })
