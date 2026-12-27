"""Refit all published comparisons from the observed samples using NumPy."""
import json
from pathlib import Path

import numpy as np

from reference import matrix, SPEEDS, require

root = Path(__file__).resolve().parents[1]
gauges = json.loads((root / 'gauges.json').read_text())
study = json.loads((root / 'study.json').read_text())
require(study['stations'] == [g['id'] for g in gauges], 'stations')
measurements = np.array([g['mm'] for g in gauges], dtype=float).T
require(measurements.shape == (1608, 3), 'data')
n = 0
maximum = 0
for row in study['records']:
    k, d = row['terms'], row['days']
    phase = np.deg2rad(np.outer(np.arange(1440, 1608), SPEEDS[:k]))
    future = np.column_stack((np.ones(168), np.stack((np.cos(phase), np.sin(phase)), -1).reshape(168, -1)))
    for policy in row['results'].values():
        start = policy['start']
        X = matrix(row, start, -1)
        y = np.concatenate([measurements[:24*d], measurements[24*start:24*(start+d)]])
        coef, _, rank, _ = np.linalg.lstsq(X, y, rcond=None)
        require(rank == X.shape[1], 'rank')
        error = np.sqrt(np.mean((future @ coef - measurements[1440:]) ** 2, axis=0))
        maximum = max(maximum, float(np.max(np.abs(error - policy['errors']))))
        n += len(error)
require(n == 192 and maximum <= 1e-6, 'holdout mismatch')
print(json.dumps(dict(holdouts=n, maximum_difference_mm=maximum)))
