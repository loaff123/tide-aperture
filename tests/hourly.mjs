// Each day limit just truncates a common candidate list. Factor every
// distinct hourly outage once per visit length, model and start day.
import assert from 'node:assert/strict'
import { design, defaults, audit } from '../engine.mjs'
import study from '../study.json' with { type: 'json' }
let horizons = 0,
  scenarios = 0,
  changed = 0
const rows = []
for (const terms of [5, 8])
  for (let days = 3; days <= 10; days++) {
    const config = { ...defaults, terms, days, outage: 'hourly' }
    const result = design(config)
    audit(result)
    const aligned = study.records.find((r) => r.days === days && r.terms === terms)
    const best = (a, f) => a.reduce((u, v) => (f(u) <= f(v) ? u : v))
    const coarse = (r) =>
      Math.max(
        ...r.scenarios.filter((s) => s.gap < 0 || s.gap % 12 === 0).map((s) => Math.max(...s.values)),
      )
    const details = result.rows.map((r) => {
      scenarios += r.scenarios.length
      assert.equal(r.scenarios.length, 1 + 2 * (24 * days - 11))
      const approx = coarse(r)
      assert.ok(r.risk >= approx - 1e-7)
      return { start: r.start, approx, risk: r.risk }
    })
    assert.equal(best(details, (r) => r.approx).start, aligned.results.robust.start)
    const changes = []
    for (let h = 21; h <= 60; h++) {
      const candidates = details.slice(0, h - 2 * days + 1)
      const a = best(candidates, (r) => r.approx),
        b = best(candidates, (r) => r.risk)
      if (a.start !== b.start)
        changes.push({ h, aligned: a.start, hourly: b.start, excessMm: +(a.risk - b.risk).toFixed(6) })
      horizons++
    }
    rows.push({ terms, days, changes })
    changed += changes.length
  }
console.log(JSON.stringify({ horizons, scenarios, changed, rows }, null, 2))
