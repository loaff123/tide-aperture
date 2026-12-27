"""Check a Tide Aperture grid by direct SVD and a separate least-squares refit."""
from copy import deepcopy
import json
from pathlib import Path
import sys

import numpy as np

SPEEDS = (28.984104, 30.0, 28.43973, 15.041069, 13.943035, 14.958931, 30.082138, 13.398661)
RMS_MM = 10.0
RTOL = 2e-7


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def validate(config):
    d, h, k = config["days"], config["horizon"], config["terms"]
    require(type(d) is int and 3 <= d <= 10, "visit length")
    require(type(h) is int and 21 <= h <= 60, "horizon")
    require(type(k) is int and k in (5, 8), "frequency set")
    require(type(config["outage"]) is bool or config["outage"] == "hourly", "outage switch")


def matrix(config, start, gap):
    length = 24 * config["days"]
    hours = np.concatenate([np.arange(length), 24 * start + np.arange(length)])
    if gap != -1:
        hours = np.delete(hours, np.s_[gap:gap + 12])
    phase = np.deg2rad(np.outer(hours, SPEEDS[:config["terms"]]))
    pairs = np.stack((np.cos(phase), np.sin(phase)), axis=-1)
    return np.column_stack((np.ones(hours.size), pairs.reshape(hours.size, -1)))


def sensitivities(x):
    # A block of two rows of X+ maps observation noise to one coefficient pair.
    # Its largest singular value is the maximum displacement per unit L2 noise.
    u, s, vt = np.linalg.svd(x, full_matrices=False)
    require(s[-1] > s[0] * max(x.shape) * np.finfo(float).eps, "rank loss")
    inverse = (vt.T / s) @ u.T
    blocks = inverse[1:].reshape(-1, 2, x.shape[0])
    return RMS_MM * np.sqrt(x.shape[0]) * np.linalg.svd(blocks, compute_uv=False)[:, 0]


def reference(config):
    validate(config)
    d = config["days"]
    gaps = [-1]
    if config["outage"] == "hourly":
        gaps.extend(g for g in range(48*d) if g % (24*d) <= 24*d - 12)
    elif config["outage"]:
        gaps.extend(range(0, 48 * d, 12))
    return {start: {g: sensitivities(matrix(config, start, g)) for g in gaps}
            for start in range(d, config["horizon"] - d + 1)}


def indexed(rows, key, expected):
    require(type(rows) is list and len(rows) == len(expected), key + " count")
    require(all(type(item[key]) is int for item in rows), key + " type")
    result = {item[key]: item for item in rows}
    require(result.keys() == expected.keys(), key + " coverage")
    return result


def vector(values, n, reason):
    require(type(values) is list and len(values) == n, reason)
    require(all(type(v) in (float, int) for v in values), reason)
    a = np.asarray(values, dtype=float)
    require(np.isfinite(a).all(), reason)
    return a


def check(item, expected):
    config = item["config"]
    k = config["terms"]
    totals = {}
    largest = 0.0
    rows = indexed(item["rows"], "start", expected)
    for start, scenarios in expected.items():
        records = indexed(rows[start]["scenarios"], "gap", scenarios)
        for gap, exact in scenarios.items():
            supplied = vector(records[gap]["values"], k, "pair values")
            error = float(np.max(np.abs(supplied - exact) / exact))
            require(error <= RTOL, f"pair error at day {start}, gap {gap}")
            largest = max(largest, error)
        totals[start] = max(float(a.max()) for a in scenarios.values())

    best = min(totals, key=totals.get)
    require(type(item["start"]) is int and item["start"] == best, "winner")
    witness = item["witness"]
    gap, idx = witness["gap"], witness["index"]
    require(type(gap) is int and gap in expected[best], "witness gap")
    require(type(idx) is int and 0 <= idx < k, "witness index")
    require(abs(expected[best][gap][idx] / totals[best] - 1) <= RTOL, "worst pair")

    x = matrix(config, best, gap)
    delta = vector(witness["delta"], x.shape[0], "perturbation")
    coeff = vector(witness["coeff"], x.shape[1], "coefficients")
    rms_error = abs(float(np.linalg.norm(delta) / np.sqrt(delta.size)) - RMS_MM)
    require(rms_error <= RMS_MM * RTOL, "noise budget")
    fit, _, rank, _ = np.linalg.lstsq(x, delta, rcond=None)
    require(rank == x.shape[1], "refit rank")
    achieved = float(np.linalg.norm(fit[1 + 2 * idx:3 + 2 * idx]))
    attainment = abs(achieved / totals[best] - 1)
    require(attainment <= RTOL, "attainment")
    coeff_error = float(np.max(np.abs(fit - coeff)))
    require(np.allclose(fit, coeff, rtol=RTOL, atol=1e-7), "refit coefficients")
    count = sum(map(len, expected.values()))
    return dict(start=best, designs=count, pairs=count*k, max_relative_error=largest,
                refit_max_abs_mm=coeff_error, rms_error_mm=rms_error, attainment_relative=attainment)


def negative_controls(item, expected):
    # Keep the independent answers fixed. Each corruption must fail for its
    # intended reason, including examples with an unchanged noise norm.
    rows, w = item["rows"], item["witness"]
    scores = rows[-1]["scenarios"][-1]["values"]
    other = next(day for day in expected if day != item["start"])
    scenarios = ("rows", 0, "scenarios")
    values = ("rows", -1, "scenarios", -1, "values")
    controls = [
        ("start count", ("rows",), rows[:-1]),
        ("start coverage", ("rows", 0, "start"), -1),
        ("gap count", scenarios, []),
        ("gap coverage", scenarios + (0, "gap"), -10),
        ("pair values", values, scores[:-1]),
        ("pair values", values + (0,), float("nan")),
        ("pair error", values + (-1,), scores[-1] * 1.001),
        ("winner", ("start",), other),
        ("witness gap", ("witness", "gap"), -2),
        ("witness index", ("witness", "index"), -1),
        ("perturbation", ("witness", "delta"), w["delta"][:-1]),
        ("noise budget", ("witness", "delta"), [0] * len(w["delta"])),
        ("attainment", ("witness", "delta"), [RMS_MM] * len(w["delta"])),
        ("refit coefficients", ("witness", "delta"), [-v for v in w["delta"]]),
        ("refit coefficients", ("witness", "coeff", 0), w["coeff"][0] + 1.0),
    ]
    count = 0
    for reason, path, replacement in controls:
        bad = deepcopy(item)
        target = bad
        for key in path[:-1]:
            target = target[key]
        target[path[-1]] = replacement
        try:
            check(bad, expected)
        except ValueError as exc:
            require(str(exc).startswith(reason), f"expected {reason}, got {exc}")
            count += 1
        else:
            raise AssertionError(f"missed corruption {reason}")
    return count


def main(path):
    grid = json.loads(Path(path).read_text(encoding="utf-8"))
    require(type(grid) is list and grid, "empty grid")
    summaries = []
    for i, item in enumerate(grid):
        answers = reference(item["config"])
        summaries.append(dict(config=item["config"], **check(item, answers)))
        if i == 0:
            rejected = negative_controls(item, answers)
    print(json.dumps(dict(cases=summaries, negative_controls=rejected,
                          designs=sum(r["designs"] for r in summaries),
                          pairs=sum(r["pairs"] for r in summaries),
                          max_relative_error=max(r["max_relative_error"] for r in summaries))))


if __name__ == "__main__":
    main(sys.argv[1])
