import { readFileSync, statSync } from 'node:fs'
import { defaults, design, report, verify, names } from './engine.mjs'
function file(path, limit) {
  if (!path || statSync(path).size > limit || !statSync(path).isFile()) throw Error('file size or type')
  return JSON.parse(new TextDecoder('utf8', { fatal: true }).decode(readFileSync(path)))
}
const gauges = file(new URL('./gauges.json', import.meta.url), 200000)
const usage =
  'node cli.mjs [--json | --demo] [config.json] [stationID]  or  node cli.mjs --verify report.json'
function main([op = '--demo', path, id, ...rest]) {
  if (op === '--help') return console.log(usage)
  if (rest.length) throw Error(usage)
  if (op === '--grid' && !id) {
    const configs = file(path, 8192)
    if (!Array.isArray(configs) || !configs.length || configs.length > 16) throw Error('grid')
    return console.log(JSON.stringify(configs.map(design)))
  }
  if (op === '--verify' && !id) {
    const r = file(path, 8000000)
    const gauge = gauges.find((g) => g.id === r?.replays?.[0]?.id)
    if (!gauge) throw Error('station')
    verify(r, gauge)
    return console.log('Recomputed all candidates, perturbation and three replays.')
  }
  if (!['--demo', '--json'].includes(op)) throw Error(usage)
  const config = path && path !== '-' ? file(path, 1024) : defaults
  const gauge = gauges.find((g) => g.id === (id || '9410230'))
  if (!gauge) throw Error('station')
  const r = report(config, gauge)
  if (op === '--json') return console.log(JSON.stringify(r))
  console.log(
    gauge.name +
      ' | ' +
      config.terms +
      ' constituents | 2 x ' +
      config.days +
      ' days | 10 mm RMS budget',
  )
  r.replays.forEach(({ start, rmse }, i) => {
    const row = r.rows[start - config.days]
    console.log(
      ['Adjacent', 'Minimax', 'Latest'][i] +
        '  D+' +
        start +
        '  ' +
        names[row.index] +
        '  ' +
        row.risk.toFixed(2) +
        ' mm worst shift  ' +
        rmse.toFixed(2) +
        ' mm holdout RMSE',
    )
  })
  console.log('Observed replay uses intact visits. Research only. Never use for navigation.')
}
try {
  main(process.argv.slice(2))
} catch (e) {
  console.error(e.code || e.message)
  process.exitCode = 1
}
