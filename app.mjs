import { names, defaults } from './engine.mjs'
const $ = (id) => document.getElementById(id)
const html = (id, s) => ($(id).innerHTML = s)
const put = (id, s) => ($(id).textContent = s)
let zh = false,
  gauges,
  data,
  series,
  selection,
  worker
const t = (a, b) => (zh ? b : a)
const fixed = (x) => x.toFixed(2)
const range = (a, n) => Array.from({ length: n }, (_, i) => a + i)
function options(id, values, active, unit) {
  html(id, values.map((v) => '<option value="' + v + '">' + v + unit + '</option>').join(''))
  $(id).value = active
}
function controls() {
  const days = t(' days', ' 天')
  options('days', range(3, 8), $('days').value || 4, days)
  options('horizon', range(21, 40), $('horizon').value || 60, days)
  options('terms', [5, 8], $('terms').value || 8, t(' constituents', ' 个分潮'))
  document.documentElement.lang = zh ? 'zh-CN' : 'en'
  const copy = {
    lang: ['简体中文', 'English'],
    title: ['When should the gauge return?', '何时再次布放潮位计？'],
    lead: [
      'Choose the second visit that makes tidal coefficients least sensitive to measurement error.',
      '在固定观测时长下，让分潮系数受测量误差的影响尽可能小。',
    ],
    controls: ['Field plan', '观测计划'],
    visit: ['Each visit', '每次观测'],
    limit: ['Finish within', '总期限'],
    model: ['Harmonic model', '调和模型'],
    epoch: ['First start · UTC', '首次开始 · UTC'],
    reset: ['Reset', '重置'],
    protect: ['Allow a 12 h outage', '考虑一次 12 小时缺测'],
    fine: ['Any hour start · slower', '可从任意整点缺测 · 较慢'],
    calendar: [
      'The date labels the schedule only. Both visits start at 00:00 UTC. The historical replay stays fixed.',
      '日期仅用于标记日程。两次布放都从 UTC 零点开始。历史回放日期固定。',
    ],
    best: ['Least sensitive start', '系数最稳的开始日'],
    metric: ['Worst pair shift', '最坏系数对位移'],
    profile: ['Compare start days', '对比开始日期'],
    units: ['mm · log scale · lower is better', '毫米 · 对数轴 · 越低越好'],
    jump: ['Best day', '推荐日'],
    replay: ['A week outside the fit', '留出一周实测检验'],
    source: [
      'NOAA CO-OPS · 1–7 March 2024 UTC · hourly heights',
      'NOAA CO-OPS · 2024 年 3 月 1 至 7 日 UTC · 逐小时潮位',
    ],
    gaugeLabel: ['Replay station', '回放站点'],
    caution: [
      'In 48 historical comparisons with half-day gaps tested at 00:00 and 12:00, the least sensitive schedule beat the latest start on intact holdout RMSE only 9 times.',
      '在按午夜和中午模拟缺测的 48 组历史比较中，系数最稳的方案只有 9 次在无缺测回放中比最晚布放的留出周误差更低。',
    ],
    note: [
      'The replay fits both intact visits from 1 January 2024. The station changes the recorded heights only. A smaller coefficient shift can still give a larger prediction error.',
      '回放从 2024 年 1 月 1 日起，使用两次无缺测的观测拟合。站点只影响实测数据。系数位移较小的方案，预测误差也可能更大。',
    ],
    details: ['What can 10 mm of measurement error change?', '10 毫米的测量误差有什么影响？'],
    about: [
      'The value bounds a change in one fitted cosine/sine pair under an RMS perturbation of 10 mm on retained observations. It is neither a confidence interval nor a water level bound. JSON includes one perturbation that attains the worst shift for the recommended day. CSV compares all days on intact historical data.',
      '在保留的观测上施加均方根为 10 毫米的扰动，指标是单个分潮余弦与正弦系数对的最大位移。它不能解释为置信区间或潮位误差上限。JSON 附推荐日达到上限的扰动，CSV 列出所有日期和无缺测历史回放误差。',
    ],
    warning: ['Research example only. Never use for navigation.', '仅供研究，请勿用于导航。'],
    notice: ['Data sources', '数据来源'],
    csv: ['Compare CSV ↓', '对比 CSV ↓'],
    json: ['Report JSON ↓', '报告 JSON ↓'],
  }
  for (const [key, v] of Object.entries(copy)) put(key, t(...v))
  for (const [id, en, cn] of [
    ['prev', 'Earlier day', '前一天'],
    ['next', 'Later day', '后一天'],
    ['seek', 'Second visit start day', '第二次观测起始日'],
  ])
    $(id).setAttribute('aria-label', t(en, cn))
}
function stamp(day) {
  const raw = $('date').value
  if (!raw || !$('date').validity.valid) return 'D+' + day
  const date = new Date(raw + 'T00:00:00Z')
  date.setUTCDate(date.getUTCDate() + day)
  return date.toLocaleDateString(zh ? 'zh-CN' : 'en-AU', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
}
const svg = (w, h, content, alt) =>
  '<svg role="img" aria-label="' +
  alt +
  '" width="100%" height="' +
  h +
  '" viewBox="0 0 ' +
  w +
  ' ' +
  h +
  '">' +
  content +
  '</svg>'
const line = (x, y, u, v, color = '#dce6e4', width = 1) =>
  '<line x1="' +
  x +
  '" y1="' +
  y +
  '" x2="' +
  u +
  '" y2="' +
  v +
  '" stroke="' +
  color +
  '" stroke-width="' +
  width +
  '"/>'
const label = (x, y, str, align = 'middle') =>
  '<text x="' + x + '" y="' + y + '" text-anchor="' + align + '">' + str + '</text>'
const trace = (coords, col, more = '') =>
  '<polyline points="' +
  coords.join(' ') +
  '" stroke="' +
  col +
  '" fill="none" stroke-linejoin="round" stroke-width="2.5" ' +
  more +
  '/>'
const point = (x, y, r, color) =>
  '<circle cx="' +
  x +
  '" cy="' +
  y +
  '" r="' +
  r +
  '" fill="' +
  color +
  '" stroke="white" stroke-width="1.5"/>'
const size = (id) => Math.floor($(id).getBoundingClientRect().width)
function curve() {
  const w = size('curve'),
    left = 48,
    right = w - 24,
    height = 157
  const log = data.rows.map((row) => Math.log10(row.risk))
  const lo = Math.min(...log),
    hi = Math.max(...log)
  const n = log.length - 1
  const X = (i) => left + ((right - left) * i) / n
  const Y = (v) => height - 17 - ((height - 38) * (v - lo)) / (hi - lo || 1)
  let s = ''
  for (let i = 0; i <= 3; i++) {
    const v = lo + ((hi - lo) * i) / 3,
      y = Y(v)
    s += line(left, y, right, y) + label(left - 6, y + 4, (10 ** v).toFixed(hi > 2.5 ? 0 : 1), 'end')
  }
  const step = w < 500 ? 4 : 7
  for (const i of new Set(range(0, step + 1).map((i) => Math.round((i * n) / step))))
    s += label(X(i), height + 5, '+' + data.rows[i].start)
  const best = data.start - data.config.days
  s += trace(
    log.map((val, i) => X(i) + ',' + Y(val)),
    '#007263',
  )
  s += line(X(selection), 6, X(selection), height - 10, '#af4a08', 1.5)
  s += point(X(best), Y(log[best]), 7, '#007263') + point(X(selection), Y(log[selection]), 5, '#b04306')
  html(
    'curve',
    svg(
      w,
      height + 13,
      s,
      t('Maximum pair shift against second visit start', '第二次开始日期与最大系数位移'),
    ),
  )
  $('curve').onclick = (e) =>
    $('status').dataset.ready === 'true' &&
    choose(
      Math.round((n * (e.clientX - $('curve').getBoundingClientRect().left - left)) / (right - left)),
    )
}
function plot() {
  const w = size('plot'),
    left = 48,
    right = w - 22,
    height = 205
  const { predicted, observed } = series[selection]
  const lo = Math.min(...predicted, ...observed),
    hi = Math.max(...predicted, ...observed)
  const X = (i) => left + ((right - left) * i) / 168
  const Y = (v) => height - 30 - (154 * (v - lo)) / (hi - lo || 1)
  let s = ''
  for (let i = 0; i <= 4; i++) {
    const v = lo + ((hi - lo) * i) / 4,
      y = Y(v)
    s += line(left, y, right, y) + label(left - 5, y + 4, (v / 1000).toFixed(1), 'end')
  }
  for (let i = 0; i < 7; i++) s += label(X(i * 24 + 12), height - 6, t('Mar ', '3/') + (i + 1))
  for (const a of [observed, predicted])
    s += trace(
      a.map((v, i) => X(i) + ',' + Y(v)),
      a === observed ? '#007263' : '#b24309',
      a === observed ? '' : 'stroke-dasharray="5 3"',
    )
  html(
    'plot',
    svg(
      w,
      height,
      s,
      t(
        'Measured and modelled heights relative to mean lower low water',
        '实测和模型潮位，基准为平均较低低潮位',
      ),
    ),
  )
}
function choose(index) {
  selection = Math.min(data.rows.length - 1, Math.max(0, index))
  const row = data.rows[selection],
    g = row.gap
  const start = row.start
  put('selected', start)
  $('seek').value = start
  $('prev').disabled = selection === 0
  $('next').disabled = selection === data.rows.length - 1
  const gap =
    g < 0
      ? t('Intact visits', '无缺测')
      : t('Loss at D+', '缺测起点 D+') +
        Math.floor(g / 24) +
        ' ' +
        String(g % 24).padStart(2, '0') +
        ':00 UTC'
  put('inspect', stamp(start) + ' · ' + fixed(row.risk) + ' mm · ' + names[row.index] + ' · ' + gap)
  const ids = [0, data.start - data.config.days, data.rows.length - 1, selection]
  const tags = [
    t('Adjacent', '连续观测'),
    t('Recommended', '推荐'),
    t('Latest', '最晚'),
    t('Inspecting', '查看中'),
  ]
  for (const [i, k] of ids.entries()) {
    const e = $('compare').children[i],
      r = data.rows[k]
    e.innerHTML =
      tags[i] +
      ' · D+' +
      r.start +
      '<b>' +
      fixed(series[k].rmse) +
      ' mm</b><span>' +
      t('Holdout RMSE', '留出周均方根误差') +
      '</span><span>' +
      t('Shift ', '位移 ') +
      fixed(r.risk) +
      ' mm</span>'
    if (i < 3) {
      e.setAttribute('aria-pressed', k === selection)
      e.onclick = () => choose(k)
    }
  }
  html(
    'legend',
    '<span>' +
      t('Recorded', '实测') +
      '</span><span>' +
      t('Model', '模型') +
      ' · D+' +
      start +
      '</span><small>m / MLLW</small>',
  )
  curve()
  plot()
}
function noise() {
  if (!data || !$('noise').closest('details').open) return
  const { delta, index, gap } = data.witness
  const h = 141,
    w = size('noise'),
    peak = Math.max(...delta.map(Math.abs))
  const n = 24 * data.config.days
  let content = line(8, 63, w - 8, 63)
  let k = 0
  for (let j = 0; j < 2 * n; j++) {
    if (gap >= 0 && j >= gap && j < gap + 12) continue
    const x = 8 + ((w - 16) * (j + 0.5)) / (2 * n)
    content += line(
      x,
      63,
      x,
      63 - (53 * delta[k++]) / peak,
      j < n ? '#007263' : '#ae4609',
      Math.max(0.75, ((w - 16) / (2 * n)) * 0.8),
    )
  }
  content += label(w * 0.25, 137, t('Visit 1', '第一次')) + label(w * 0.75, 137, t('Visit 2', '第二次'))
  html(
    'noise',
    svg(w, h, content, t('Signed synthetic hourly errors by visit', '两次观测的模拟逐时误差')),
  )
  put(
    'disturbance',
    t('Constructed errors on retained hours. Peak magnitude ', '保留时段上的构造误差，峰值 ') +
      fixed(peak) +
      t(' mm, RMS 10 mm. Refit shifts ', ' 毫米，均方根 10 毫米。重新拟合后 ') +
      names[index] +
      t(' by ', ' 的系数对移动 ') +
      fixed(Math.hypot(data.witness.coeff[2 * index + 1], data.witness.coeff[2 * index + 2])) +
      ' mm.',
  )
}
$('noise').closest('details').ontoggle = noise
function draw() {
  const { days, horizon, terms, outage } = data.config
  const best = data.rows[data.start - days]
  put('winner', best.start)
  put('risk', fixed(best.risk))
  put('when', stamp(best.start))
  put('which', names[best.index] + t(' · 10 mm RMS disturbance', ' · 均方根扰动 10 mm'))
  const bars = document.querySelectorAll('.ruler i')
  for (const b of bars) b.style.width = (100 * days) / horizon + '%'
  bars[1].style.left = (100 * best.start) / horizon + '%'
  html(
    'period',
    '<span>D+0 – ' +
      (days - 1) +
      '</span><span>D+' +
      best.start +
      ' – ' +
      (best.start + days - 1) +
      '</span><span>' +
      48 * days +
      t(' hours', ' 小时') +
      '</span>',
  )
  put(
    'cost',
    outage
      ? outage === 'hourly'
        ? t(
            'One loss starting at any full hour within a visit.',
            '单次缺测从任意整点开始，须在该次观测内结束。',
          )
        : t('One loss starting at 00:00 or 12:00 UTC.', '一次缺测从 UTC 00:00 或 12:00 开始。')
      : t('Intact visits only.', '仅考虑完整观测。'),
  )
  const values = names.slice(0, terms).map((_, i) => Math.max(...best.scenarios.map((s) => s.values[i])))
  put(
    'proof',
    t(
      'Largest shifts by constituent at the recommended start. Each can require a different disturbance.',
      '推荐日各分潮的最大系数位移。每项可能对应不同扰动。',
    ),
  )
  html(
    'bars',
    values
      .map(
        (v, i) =>
          '<div><b>' +
          names[i] +
          '</b> ' +
          fixed(v) +
          ' mm<i style="width:' +
          (100 * v) / best.risk +
          '%"></i></div>',
      )
      .join(''),
  )
  $('seek').min = days
  $('seek').max = horizon - days
  choose(selection)
  noise()
  put(
    'status',
    data.rows.length +
      t(' starts · ', ' 个日期 · ') +
      best.scenarios.length +
      t(' scenarios each', ' 种情景/日'),
  )
}
function busy(flag) {
  $('status').dataset.ready = String(!flag)
  for (const e of document.querySelectorAll('button,select,input')) e.disabled = flag
  $('hourly').disabled = flag || !$('outage').checked
  if (flag) put('status', t('Calculating…', '计算中…'))
}
function fail() {
  $('error').hidden = false
  put(
    'error',
    t('Calculation unavailable. Reload and check the data files.', '无法计算，请刷新并检查数据文件。'),
  )
  put('status', t('Unavailable', '不可用'))
}
function run() {
  busy(true)
  const config = {
    days: +$('days').value,
    horizon: +$('horizon').value,
    terms: +$('terms').value,
    outage: $('outage').checked && ($('hourly').checked ? 'hourly' : true),
  }
  const gauge = gauges.find((g) => g.id === $('station').value)
  worker = new Worker('./worker.mjs', { type: 'module' })
  worker.onerror = fail
  worker.onmessage = (e) => {
    worker.terminate()
    if (e.data.error) return fail()
    ;({ data, series } = e.data)
    selection = data.start - data.config.days
    busy(false)
    draw()
  }
  worker.postMessage({ config, gauge })
}
function save(ext, content) {
  const a = document.createElement('a')
  a.download = 'tide-aperture.' + ext
  a.href = URL.createObjectURL(
    new Blob([content], { type: ext === 'csv' ? 'text/csv' : 'application/json' }),
  )
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
$('json').onclick = () => save('json', JSON.stringify(data) + '\n')
$('csv').onclick = () =>
  save(
    'csv',
    [
      'start_day,worst_mm,constituent,gap_index,holdout_rmse_mm',
      ...data.rows.map((r, i) =>
        [r.start, fixed(r.risk), names[r.index], r.gap, fixed(series[i].rmse)].join(','),
      ),
    ].join('\r\n') + '\r\n',
  )
$('lang').onclick = () => {
  zh = !zh
  controls()
  draw()
}
$('next').onclick = () => choose(selection + 1)
$('prev').onclick = () => choose(selection - 1)
$('jump').onclick = () => choose(data.start - data.config.days)
$('seek').oninput = () => choose(+$('seek').value - data.config.days)
$('date').onchange = () => draw()
for (const id of ['days', 'terms', 'horizon', 'outage', 'hourly', 'station']) $(id).onchange = run
$('reset').onclick = () => {
  for (const key of ['days', 'terms', 'horizon']) $(key).value = defaults[key]
  $('hourly').checked = false
  $('outage').checked = true
  $('station').value = gauges[0].id
  $('date').value = '2024-01-01'
  run()
}
window.onresize = () => {
  if (data) {
    curve()
    plot()
    noise()
  }
}
html(
  'contours',
  '<svg viewBox="0 0 840 230" preserveAspectRatio="none">' +
    range(0, 33)
      .map(
        (i) =>
          '<path fill="none" stroke="#92dbc3" stroke-opacity=".13" d="M' +
          (95 + i * 7) +
          ' 255 C ' +
          (200 + i * 5) +
          ' 40 ' +
          (280 + i * 7) +
          ' 210 ' +
          (340 + i * 5) +
          ' 40 S 700 ' +
          (250 - i * 8) +
          ' 920 ' +
          (60 + i * 5) +
          '"/>',
      )
      .join('') +
    '</svg>',
)
html('compare', '<button></button>'.repeat(3) + '<div></div>')
controls()
busy(true)
try {
  const res = await fetch('./gauges.json')
  if (!res.ok) throw Error()
  gauges = await res.json()
  run()
} catch {
  fail()
}
