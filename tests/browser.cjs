const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const http = require('node:http')
const { execFileSync } = require('node:child_process')
const { chromium } = require('playwright')

const here = path.resolve(__dirname, '..')
const root = process.env.STATIC_ROOT || here
const capture = process.env.CAPTURE
const prefix = '/tide-aperture/'
const gauges = JSON.parse(fs.readFileSync(path.join(here, 'gauges.json'), 'utf8'))
const files = new Set([
  'index.html',
  'style.css',
  'app.mjs',
  'engine.mjs',
  'linear.mjs',
  'worker.mjs',
  'gauges.json',
  'LICENSE',
  'NOTICE.md',
])
const mime = {
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.html': 'text/html',
}
const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, 'http://127.0.0.1').pathname
  const file = pathname.slice(prefix.length) || 'index.html'
  if (req.method !== 'GET' || !pathname.startsWith(prefix) || !files.has(file))
    return res.writeHead(404).end()
  fs.readFile(path.join(root, file), (err, buf) => {
    if (err) return res.writeHead(404).end()
    res.setHeader('Content-Type', (mime[path.extname(file)] || 'text/plain') + '; charset=utf-8')
    res.end(buf)
  })
})

// Cross-runtime transcendental functions can differ slightly between Node and Chromium.
function compareCli(a, b, field = 'report') {
  if (typeof a === 'number') {
    assert(Number.isFinite(b) && Math.abs(a - b) <= 1e-8 * Math.max(1, Math.abs(a)), field)
  } else if (a && typeof a === 'object') {
    assert.equal(Array.isArray(b), Array.isArray(a), field)
    assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort(), field)
    for (const key of Object.keys(a)) compareCli(a[key], b[key], field + '.' + key)
  } else assert.equal(a, b, field)
}

function checkCSV(csv, report, gauge, model) {
  const [header, ...rows] = csv.trim().split(/\r?\n/)
  assert.equal(header, 'start_day,worst_mm,constituent,gap_index,holdout_rmse_mm')
  const { config, rows: candidates } = report
  assert.equal(rows.length, config.horizon - 2 * config.days + 1)
  const remaining = new Map(candidates.map((r) => [String(r.start), r]))
  for (const line of rows) {
    const fields = line.split(',')
    assert.equal(fields.length, 5)
    const [day, worst, constituent, gap, rmse] = fields
    const candidate = remaining.get(day)
    assert(candidate, 'Unexpected or repeated start day ' + day)
    remaining.delete(day)
    assert(Math.abs(Number(worst) - candidate.risk) <= 0.0051, line)
    assert.equal(constituent, model.names[candidate.index])
    assert.equal(gap, String(candidate.gap))
    const prediction = model.replay(config, Number(day), gauge)
    assert(Math.abs(Number(rmse) - prediction.rmse) <= 0.0051, line)
  }
  assert.equal(remaining.size, 0)
}

async function exercise(browser, url, width, model, cli) {
  const mobile = width < 500
  const page = await browser.newPage({
    viewport: { width, height: mobile ? 844 : 940 },
    isMobile: mobile,
    hasTouch: mobile,
  })
  page.setDefaultTimeout(20000)
  const get = (id) => page.locator('#' + id)
  const click = (el) => (mobile ? el.tap() : el.click())
  const save = (name, bytes) => {
    if (capture) fs.writeFileSync(path.join(capture, width + '-' + name), bytes)
  }
  const errors = [],
    issues = [],
    requests = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('requestfailed', (r) => errors.push([r.url(), r.failure()?.errorText]))
  page.on('response', (r) => {
    if (!r.ok() && r.status() !== 304) errors.push([r.status(), r.url()])
  })
  page.on('request', (r) => requests.push([r.method(), r.url()]))
  async function checkView(label) {
    assert.deepEqual(
      await page.evaluate(() => [innerWidth, document.documentElement.scrollWidth <= innerWidth]),
      [width, true],
      label + ' viewport or overflow',
    )
    const violations = await page.evaluate(async () => {
      const report = await window.axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] },
      })
      return report.violations.map((v) => [v.id, v.nodes.map((n) => [n.target, n.failureSummary])])
    })
    if (violations.length) issues.push({ label, violations })
    if (capture) save(label + '.png', await page.screenshot({ fullPage: true, animations: 'disabled' }))
  }
  async function ready(values = {}) {
    await page.waitForFunction(
      (expected) =>
        document.querySelector('#status[data-ready="true"]') &&
        Object.entries(expected).every(
          ([id, v]) => document.getElementById(id)?.textContent.trim() === String(v),
        ),
      values,
    )
  }
  async function download(id) {
    const pending = page.waitForEvent('download')
    await click(get(id))
    const file = await pending
    assert(
      file
        .suggestedFilename()
        .toLowerCase()
        .endsWith('.' + id),
    )
    return fs.readFileSync(await file.path(), 'utf8')
  }
  async function exportsFor(label, config, station) {
    const json = await download('json')
    const report = JSON.parse(json)
    const gauge = gauges.find((g) => g.id === station)
    assert.deepEqual(report.config, config)
    assert.equal(report.replays[0].id, station)
    assert(model.verify(report, gauge))
    if (label === 'demo') compareCli(cli, report)
    const best = report.rows.find((r) => r.start === report.start)
    await ready({ winner: best.start, risk: best.risk.toFixed(2) })
    const csv = await download('csv')
    checkCSV(csv, report, gauge, model)
    save(label + '.json', json)
    save(label + '.csv', csv)
  }

  const initial = { winner: 42, risk: '38.61', selected: 42 }
  try {
    await page.goto(url)
    await ready(initial)
    assert.match(await page.locator('html').getAttribute('lang'), /^en/)
    assert.equal(await get('station').inputValue(), '9410230')
    assert(await get('outage').isChecked())
    await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') })
    await checkView('demo')
    await exportsFor('demo', model.defaults, '9410230')
    if (mobile) await get('next').tap()
    else await get('next').press('Enter')
    await ready({ winner: 42, selected: 43 })
    await click(get('lang'))
    await ready()
    assert.equal(await page.locator('html').getAttribute('lang'), 'zh-CN')
    assert.match(await page.locator('body').innerText(), /[\u4e00-\u9fff]{4}/)
    await checkView('zh')
    for (const [id, value] of [
      ['station', '8724580'],
      ['horizon', '30'],
      ['terms', '5'],
      ['days', '3'],
    ]) {
      await get(id).selectOption(value)
      await ready()
      assert.equal(await get(id).inputValue(), value)
    }
    if (mobile) await get('outage').tap()
    else await get('outage').press('Space')
    await ready()
    assert(!(await get('outage').isChecked()))
    await checkView('changed')
    await exportsFor('changed', { days: 3, horizon: 30, terms: 5, outage: false }, '8724580')
    await click(get('outage'))
    await ready()
    await get('horizon').selectOption('22')
    await ready({ winner: 10 })
    await click(get('hourly'))
    await ready({ winner: 19 })
    await exportsFor('hourly', { days: 3, horizon: 22, terms: 5, outage: 'hourly' }, '8724580')
    await click(get('details'))
    await page.locator('#noise svg').waitFor()
    await checkView('hourly')
    await click(get('reset'))
    await ready(initial)
    assert.equal(await get('station').inputValue(), '9410230')
    assert(await get('outage').isChecked())
    await page.reload()
    await ready(initial)
    assert(requests.every(([method, u]) => method === 'GET' && u.startsWith(url)))
    assert.deepEqual(errors, [])
    assert.deepEqual(issues, [])
  } finally {
    console.log(JSON.stringify({ width, requests: requests.length, errors, issues }))
    await page.close()
  }
}

async function main() {
  const model = await import('../engine.mjs')
  const cli = JSON.parse(
    execFileSync(process.execPath, ['cli.mjs', '--json'], { cwd: here, encoding: 'utf8' }),
  )
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium' })
  try {
    let url = process.argv[2]
    if (!url) {
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
      url = 'http://127.0.0.1:' + server.address().port + prefix
    }
    assert.equal(new URL(url).pathname, prefix)
    if (capture) fs.mkdirSync(capture, { recursive: true })
    for (const width of [1280, 390]) await exercise(browser, url, width, model, cli)
  } finally {
    await browser.close()
    if (server.listening) server.close()
  }
}

main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
