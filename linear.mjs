// Column-major input. Modified Gram-Schmidt with a second full pass.
// Return orthonormal columns and the rows of the inverse triangular factor.
export function dot(a, b) {
  let sum = 0
  for (let k = 0; k < a.length; k++) sum += a[k] * b[k]
  return sum
}
export function factor(columns) {
  const n = columns.length,
    m = columns[0]?.length
  if (!n || !m || m < n || columns.some((c) => c.length !== m)) throw Error('matrix dimensions')
  const q = [],
    R = Array.from({ length: n }, () => new Float64Array(n))
  for (let j = 0; j < n; j++) {
    const col = Float64Array.from(columns[j])
    for (let pass = 0; pass < 2; pass++)
      for (let i = 0; i < j; i++) {
        const v = q[i],
          a = dot(col, v)
        R[i][j] += a
        for (let k = 0; k < m; k++) col[k] -= a * v[k]
      }
    const norm = Math.sqrt(dot(col, col))
    if (!Number.isFinite(norm) || norm <= 1e-10 * Math.sqrt(m)) throw Error('unresolved design')
    R[j][j] = norm
    for (let k = 0; k < m; k++) col[k] /= norm
    q.push(col)
  }
  const B = Array.from({ length: n }, () => new Float64Array(n))
  for (let i = n - 1; i >= 0; i--) {
    B[i][i] = 1 / R[i][i]
    for (let j = i + 1; j < n; j++) {
      let s = 0
      for (let k = i + 1; k <= j; k++) s += R[i][k] * B[k][j]
      B[i][j] = -s / R[i][i]
    }
  }
  // Reject numerically fragile fits, including any large inverse due to
  // accumulated cancellation even when the individual diagonals pass.
  const normF = (M) => Math.sqrt(M.reduce((s, r) => s + dot(r, r), 0))
  const conditionBound = normF(R) * normF(B)
  if (!(conditionBound < 1e8)) throw Error('unresolved design')
  return { q, B, conditionBound }
}
export function fit({ q, B }, y) {
  if (y.length !== q[0].length || !y.every(Number.isFinite)) throw Error('observations')
  const proj = q.map((v) => dot(v, y))
  return B.map((row) => dot(row, proj))
}
// Largest singular value of a row pair, via its 2x2 row Gram matrix.
export function pair(a, b) {
  const u = dot(a, a),
    v = dot(a, b),
    w = dot(b, b)
  const radius = Math.hypot(u - w, 2 * v)
  return { gain: Math.sqrt((u + w + radius) / 2), angle: Math.atan2(2 * v, u - w) / 2 }
}
