import { dot, factor, pair, fit } from './linear.mjs'
export const names = ['M2', 'S2', 'N2', 'K1', 'O1', 'P1', 'K2', 'Q1']
const speeds = [28.984104, 30, 28.43973, 15.041069, 13.943035, 14.958931, 30.082138, 13.398661]
export const defaults = { days: 4, horizon: 60, terms: 8, outage: true }
const assert = (ok, msg) => {
  if (!ok) throw Error(msg)
}
export function validate(c) {
  assert(
    c && typeof c === 'object' && Object.keys(c).sort().join(',') === 'days,horizon,outage,terms',
    'configuration',
  )
  assert(Number.isInteger(c.days) && c.days >= 3 && c.days <= 10, 'visit length')
  assert(Number.isInteger(c.horizon) && c.horizon >= 21 && c.horizon <= 60, 'horizon')
  assert([5, 8].includes(c.terms) && [true, false, 'hourly'].includes(c.outage), 'model')
}
const hours = Array.from({ length: 67 * 24 }, (_, t) => t)
const basis = [new Float64Array(hours.length).fill(1)]
for (const speed of speeds) {
  const phase = hours.map((t) => (Math.PI / 180) * speed * t)
  basis.push(Float64Array.from(phase, Math.cos), Float64Array.from(phase, Math.sin))
}
export function times(c, s, gap = -1) {
  validate(c)
  const len = 24 * c.days
  assert(Number.isInteger(s) && s >= c.days && s <= c.horizon - c.days, 'start')
  assert(
    gap === -1 ||
      (c.outage &&
        Number.isInteger(gap) &&
        gap >= 0 &&
        (c.outage === 'hourly' ? gap % len <= len - 12 : gap % 12 === 0) &&
        gap < 2 * len),
    'gap',
  )
  const t = hours.slice(0, len).concat(hours.slice(24 * s, 24 * s + len))
  if (gap >= 0) t.splice(gap, 12)
  return t
}
function matrix(terms, t) {
  return basis.slice(0, 1 + terms * 2).map((col) => {
    const data = new Float64Array(t.length)
    for (let k = 0; k < t.length; k++) data[k] = col[t[k]]
    return data
  })
}
function compute(c, s, gap) {
  const t = times(c, s, gap)
  const model = factor(matrix(c.terms, t))
  const values = []
  for (let j = 1; j < model.B.length; j += 2)
    values.push(10 * Math.sqrt(t.length) * pair(model.B[j], model.B[j + 1]).gain)
  return { model, t, values }
}
// The two visits are mirror symmetric. Select the earliest gap of each
// reflected pair deterministically, while checking both computed values.
function worst(scenarios) {
  for (let j = 1; j < scenarios.length; j++) {
    const mirror = scenarios[scenarios.length - j]
    assert(
      scenarios[j].values.every((v, i) => Math.abs(v - mirror.values[i]) <= 1e-9 * v),
      'symmetry',
    )
  }
  let risk = -Infinity,
    index,
    gap
  for (const test of scenarios.slice(0, 1 + Math.floor(scenarios.length / 2)))
    test.values.forEach((v, i) => {
      if (v > risk) {
        risk = v
        index = i
        gap = test.gap
      }
    })
  return { risk, index, gap }
}
export function candidate(c, start) {
  const scenarios = [{ gap: -1, values: compute(c, start, -1).values }]
  if (c.outage === 'hourly') {
    // Reversing the full timeline swaps visits and orthogonally transforms
    // each coefficient pair. All pair norms are unchanged. Use one member
    // per orbit and list the exact counterpart without a second solve.
    const mirror = []
    for (let gap = 0; gap <= 24 * c.days - 12; gap++) {
      const { values } = compute(c, start, gap)
      scenarios.push({ gap, values })
      mirror.push({ gap: 48 * c.days - 12 - gap, values: values.slice() })
    }
    scenarios.push(...mirror.reverse())
  } else if (c.outage)
    for (let gap = 0; gap < 48 * c.days; gap += 12)
      scenarios.push({ gap, values: compute(c, start, gap).values })
  return { start, scenarios, ...worst(scenarios) }
}
function witness(c, row) {
  const { gap, index, start } = row
  const { t, model } = compute(c, start, gap)
  const { B, q } = model
  const a = B[1 + index * 2],
    b = B[2 + index * 2]
  const { gain, angle } = pair(a, b)
  // Normalised transpose image of the dominant left singular vector.
  const weights = a.map(
    (v, i) => (10 * Math.sqrt(t.length) * (Math.cos(angle) * v + Math.sin(angle) * b[i])) / gain,
  )
  const delta = t.map((_, k) => q.reduce((sum, col, i) => sum + col[k] * weights[i], 0))
  const coeff = fit(model, delta)
  return { gap, index, delta, coeff }
}
export function design(config = defaults) {
  validate(config)
  const rows = []
  for (let start = config.days; start <= config.horizon - config.days; start++)
    rows.push(candidate(config, start))
  const win = rows.reduce((a, b) => (b.risk < a.risk ? b : a))
  return { config: { ...config }, start: win.start, rows, witness: witness(config, win) }
}
function predict(beta, t) {
  let sum = 0
  for (let j = 0; j < beta.length; j++) sum += beta[j] * basis[j][t]
  return sum
}
export function validateGauge(g) {
  assert(
    g &&
      typeof g.name === 'string' &&
      /^[A-Za-z0-9 -]{1,30}$/.test(g.name) &&
      typeof g.id === 'string' &&
      /^[0-9]{7}$/.test(g.id),
    'station',
  )
  assert(
    Array.isArray(g.mm) &&
      g.mm.length === hours.length &&
      Array.from(g.mm).every((v) => Number.isInteger(v) && Math.abs(v) <= 50000),
    'gauge series',
  )
}
export function replay(c, start, gauge, gap = -1) {
  validateGauge(gauge)
  const t = times(c, start, gap)
  const model = factor(matrix(c.terms, t))
  const beta = fit(
    model,
    t.map((i) => gauge.mm[i]),
  )
  const observed = gauge.mm.slice(1440)
  const predicted = observed.map((_, i) => predict(beta, 1440 + i))
  const residual = predicted.map((v, i) => v - observed[i])
  const training = t.map((i) => predict(beta, i) - gauge.mm[i])
  return {
    id: gauge.id,
    start,
    gap,
    beta,
    predicted,
    observed,
    trainRMSE: Math.sqrt(dot(training, training) / t.length),
    rmse: Math.sqrt(dot(residual, residual) / observed.length),
  }
}
export function audit(d) {
  const { config: c, start, rows, witness: w } = d
  validate(c)
  const win = rows.find((r) => r.start === start)
  assert(win && w.gap === win.gap && w.index === win.index, 'winner')
  const { model, t } = compute(c, start, w.gap)
  assert(
    w.delta.length === t.length && Math.abs(Math.sqrt(dot(w.delta, w.delta) / t.length) - 10) < 1e-7,
    'perturbation',
  )
  const beta = fit(model, w.delta)
  assert(
    w.coeff.length === beta.length && beta.every((v, i) => Math.abs(v - w.coeff[i]) < 1e-7),
    'refit',
  )
  assert(
    Math.abs(Math.hypot(beta[1 + 2 * w.index], beta[2 + 2 * w.index]) - win.risk) < 1e-7,
    'attainment',
  )
  return true
}
export function report(c, gauge) {
  const d = design(c)
  audit(d)
  const picks = [d.rows[0].start, d.start, d.rows.at(-1).start]
  return { format: 'tide-aperture/1', ...d, replays: picks.map((s) => replay(c, s, gauge)) }
}
export function verify(r, gauge) {
  assert(r?.format === 'tide-aperture/1', 'format')
  audit(r)
  const expected = report(r.config, gauge)
  function check(a, b, key) {
    if (['start', 'gap', 'index', 'terms', 'days', 'horizon'].includes(key)) return a === b
    if (typeof a === 'number')
      return Number.isFinite(b) && Math.abs(a - b) <= 1e-8 * Math.max(1, Math.abs(a))
    if (a && typeof a === 'object')
      return (
        !!b &&
        typeof b === 'object' &&
        Array.isArray(a) === Array.isArray(b) &&
        Object.keys(a).length === Object.keys(b).length &&
        Object.keys(a).every((k) => Object.hasOwn(b, k) && check(a[k], b[k], k))
      )
    return a === b
  }
  assert(check(expected, r), 'report differs from recomputation')
  return true
}
