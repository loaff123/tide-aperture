# Two visits to a tide gauge

## The question

A field class can leave a logger in the water for two equal visits. When should it return to best constrain the fitted sine and cosine terms? [NOAA's hydrographic guidance](https://nauticalcharts.noaa.gov/publications/docs/standards-and-requirements/specs/hssd-2016.pdf#page=68) discusses the roughly 182.6-day separation scale of K1 and P1. Even the longest horizon here is far shorter. A short gappy series can have full mathematical rank and still produce unreliable estimates. An apparently good fit is insufficient evidence of separation.

[Codiga's UTide report](https://www.po.gso.uri.edu/~codiga/utide/2011Codiga-UTide-Report.pdf) covers harmonic analysis of uniform and irregular samples, including nodal corrections. Tide Aperture asks a narrower, prospective question. It searches the allowable dates under a fixed time budget and produces an error signal realising the largest fitted-pair shift. The benefit to field classes is a design hypothesis. No field usability study was conducted.

## Objective and construction

Write X for one column of ones followed by cosine and sine columns at the [listed speeds](NOTICE.md), evaluated on retained hourly samples. There is one common intercept. A change e in the height vector changes the least-squares estimate by X⁺e. Let P select a pair of rows. Over all errors with RMS at most 10 mm on n retained hours, the maximum pair displacement is

```text
10 sqrt(n) × largest singular value of P X⁺.
```

A constant shift in time origin just rotates each pair. This metric therefore does not depend on a station's phase reference. It measures Euclidean movement in the two coefficients, which also bounds the change in amplitude. It gives no direct bound on phase, the error of a future height or the omitted physics. The assumed RMS ball allows correlated errors and individual errors above 10 mm.

[linear.mjs](linear.mjs) computes a thin QR factorisation with twice-orthogonalised modified Gram–Schmidt. Reject small diagonals and a Frobenius condition bound of 10⁸ or above. Work with R directly rather than forming normal equations. With B = R⁻¹, the squared gains are eigenvalues of (P B)(P B)ᵀ, just a two-by-two matrix. For a unit dominant eigenvector u, a maximiser is

```text
e = 10 sqrt(n) Q (P B)ᵀ u / ||(P B)ᵀ u||₂.
```

[engine.mjs](engine.mjs) constructs that vector and refits it. It enumerates all allowed integer starts and takes the maximum over pairs and outages, then the minimum across dates. The earliest start wins an exact tie. Work per scenario is O(n p² + p³) for p columns. The worker returns the full candidate table. The CLI verifier recomputes that table, checks discrete fields exactly and uses a numerical tolerance of 10⁻⁸ times max(1, absolute reference value) on continuous fields.

Reflecting time about the midpoint of the experiment swaps visits, reverses rows and applies an orthogonal transformation within each pair. Thus a missing block starting at concatenated index g has the same gains as index 48d − 12 − g for d days per visit. At half-day resolution both are solved, checked and the earlier block represents a tie. Hourly mode reuses the reflected gain. The independent SVD evaluates both sides directly. The symmetry would fail for unequal visits or an asymmetric mask.

## Replays and a counterexample

[Observed heights](NOTICE.md) cover the first 67 days of 2024. Each model uses only the scheduled hours within the first 60 days. The final 168 hours never enter the fit or date ranking. The same visits, model and error budget are used for each strategy, varying the second start only. For replay, all visits are intact. No simulated disturbances are added to observations. Times are indexed from 1 January 00:00 UTC. Example for four days per visit, eight constituents and one possible 12-hour outage aligned to midnight or noon, all numbers in mm.

| Schedule | Start | Worst shift | La Jolla RMSE | Key West RMSE | Wilmington RMSE |
|---|---:|---:|---:|---:|---:|
| Adjacent windows | 4 | 1273.85 | 1454.70 | 721.54 | 2657.51 |
| Latest possible | 56 | 243.20 | 195.66 | 302.38 | 800.55 |
| Best with intact design | 42 | 38.61 | 164.97 | 130.01 | 198.76 |
| Best with outage protection | 42 | 38.61 | 164.97 | 130.01 | 198.76 |

The intact design is rescored under the same outage test. Here both searches selected the same day. With five terms the intact search instead selected day 10 and protection selected day 38, improving worst shift from 23.883 to 23.794 mm.

[Across all 16 designs](study.json) with a 60-day limit, outage protection changed the intact optimum in only three. Across 48 station and design combinations, the protected plan beat adjacent visits on intact replay RMSE in 36 and the latest return in 9. In La Jolla with 10 days per visit and eight terms, returning at D+42 yielded 77.21 mm RMSE against 61.27 mm at D+50. Later data are closer to the test week. Model bias, omitted constituents, weather and instrument offsets may dominate. These comparisons share one week across three selected stations, with many overlapping windows. They are descriptive and cannot demonstrate general forecast skill. Station choice required continuous unflagged data. See [data notice](NOTICE.md).

[Allowing every full hour](hourly.json) changed recommendations in 21 of 640 combinations. The largest penalty for following the coarser plan was 0.201277 mm under the hourly loss model. The extended mode remains limited to one complete 12-hour gap inside one visit. It omits random dropouts, different vertical datums, time drift and any change in field cost with the return date. Visits start at midnight UTC with no turnaround allowance.

## Validation

- [NumPy reference](reference.json) independently built and decomposed 13,062 designs, comparing 95,949 pair gains. Maximum relative error was below 2.1 × 10⁻¹³. The independent least-squares refits reached the stated limits. All 15 negative controls failed as intended. JavaScript rejected 31 additional corruptions and invalid cases, including a daily-sampling alias. Altering only held-out heights left fitted coefficients unchanged.
- [Replay test](tests/replay.py) independently reproduced all 192 published RMSE values to within 0.000001 mm of the rounded records. [Grid checks](tests/hourly.mjs) reuse the same candidates for truncated horizons across 1,920 combinations of visit length, model, horizon and loss mode. Those checks test internal consistency. Only the seven configurations in the reference grid have full independent SVD comparisons.
- [Resource record](performance.json) on Linux with Node 24.22.3, AMD EPYC 9V74, one JS thread. Five default report builds including the witness and three replays took 354–450 ms each, peak process RSS 59.23 MiB. Large hourly searches cost more. Python 3.12.14 with NumPy 2.3.5 supplied the independent checks.
- Chromium 156, project subpath, 1280 and 390 CSS pixels with touch emulation at the smaller size. Covered start selection, model, horizon, gauge, outage settings, both languages, refresh, JSON, CSV, expanded witness, console and network. No findings on tested axe tags for WCAG 2 A/AA and 2.1 AA. Other engines, physical devices and assistive technology remain untested.
- Runtime uses no external packages. Tests use Playwright (Apache-2.0), axe-core (MPL-2.0), optional fsevents (MIT) and NumPy (BSD family with bundled notices). Dev dependencies are excluded from both distributions.
