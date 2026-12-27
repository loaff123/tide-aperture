import assert from 'node:assert/strict'
import { design, replay, defaults, names, audit } from '../engine.mjs'
import gauges from '../gauges.json' with { type: 'json' }
const round = (x) => Number(x.toFixed(6))
const records = []
let cases = 0,
  matrices = 0
for (const terms of [5, 8])
  for (let days = 3; days <= 10; days++) {
    const config = { ...defaults, days, terms }
    const d = design(config)
    audit(d)
    matrices += d.rows.length * (4 * days + 1)
    const nominal = (r) => Math.max(...r.scenarios[0].values)
    const best = (a, f) => a.reduce((u, v) => (f(u) <= f(v) ? u : v))
    // Only the upper search limit changes. Exhaust each shorter prefix
    // for both outage policies, without redoing identical factorizations.
    for (let h = 21; h <= 60; h++) {
      const subset = d.rows.filter((r) => r.start + days <= h)
      assert.equal(subset.length, h - days * 2 + 1)
      for (const f of [nominal, (r) => r.risk]) {
        const win = best(subset, f)
        assert.ok(f(win) > 0 && subset.every((r) => f(r) >= f(win)))
        cases++
      }
    }
    const row = d.rows[d.start - days]
    const alternatives = {
      adjacent: d.rows[0],
      latest: d.rows.at(-1),
      intactBest: best(d.rows, nominal),
      robust: row,
    }
    const results = {}
    for (const [method, r] of Object.entries(alternatives)) {
      results[method] = {
        start: r.start,
        gap: r.gap,
        name: names[r.index],
        risk: round(r.risk),
        intact: round(nominal(r)),
        errors: gauges.map((g) => round(replay(config, r.start, g).rmse)),
      }
    }
    records.push({ days, terms, results })
  }
console.log(JSON.stringify({ stations: gauges.map((g) => g.id), cases, matrices, records }, null, 2))
