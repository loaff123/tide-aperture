import { report, replay } from './engine.mjs'
self.onmessage = ({ data: { config, gauge } }) => {
  try {
    const data = report(config, gauge)
    const series = data.rows.map((r) => replay(config, r.start, gauge))
    self.postMessage({ data, series })
  } catch {
    self.postMessage({ error: true })
  }
}
