# Tide Aperture

[Try Tide Aperture · 在线体验](https://loaff123.github.io/tide-aperture/)

Eight days of tide gauge time can produce very different harmonic fits. Recording for four days, then returning on day 42, limits the worst coefficient-pair shift to 38.61 mm in this experiment. Putting the same hours back to back allows a 1,273.85 mm shift for the same 10 mm RMS disturbance.

Use this to compare short sampling designs and teach harmonic separation. **Research only. Never use for navigation, safety decisions or operational forecasting.** The recommendation minimises sensitivity of fitted coefficients. It beat the latest start on held-out prediction error in only 9 of 48 comparisons.

## Try it offline

With Node 22.12+ in the source directory, run one command. No installation or network is needed.

```sh
node cli.mjs
```

```text
La Jolla | 8 constituents | 2 x 4 days | 10 mm RMS budget
Adjacent  D+4  P1  1273.85 mm worst shift  1454.70 mm holdout RMSE
Minimax  D+42  K1  38.61 mm worst shift  164.97 mm holdout RMSE
Latest  D+56  O1  243.20 mm worst shift  195.66 mm holdout RMSE
Observed replay uses intact visits. Research only. Never use for navigation.
```

For the interactive version, build into a fresh folder and open [the local planner](http://127.0.0.1:3077/tide-aperture/). A local HTTP server allows browser modules and the worker to load.

```sh
mkdir -p preview
sh tests/static.sh preview/tide-aperture
python3 -m http.server 3077 --bind 127.0.0.1 --directory preview
```

- Click the sensitivity curve or use the slider and arrow keys. The upper panel keeps the best start visible while the lower trace changes with the selected day.
- Change to five constituents, three days per visit and a 22-day limit. Enable outage protection. Allowing a 12-hour loss starting at any whole hour changes the answer from D+10 to D+19. The improvement is just 0.008 mm. Consider field costs before changing dates.
- Expand the last section for a constructed error signal that reaches the displayed limit. CSV exports every candidate with its intact replay error. JSON includes every scenario, one attaining disturbance and the adjacent, recommended and latest replays.
- Set the calendar to label your planned visits. D+0 means the first start at midnight UTC. Only relative offsets enter the calculation and exports. All recorded heights are from the fixed 2024 example.

## Inputs and reports

```sh
echo '{"days":3,"horizon":22,"terms":5,"outage":"hourly"}' > plan.json
node cli.mjs --demo plan.json 8724580
node cli.mjs --json plan.json 8724580 > result.json
node cli.mjs --verify result.json
```

Use four keys in a UTF-8 JSON file (up to 1,024 bytes). Use unique keys and integer day counts. The parser uses standard JavaScript JSON number and duplicate-key semantics.

| Key | Accepted values |
|---|---|
| days | 3–10 whole days per visit, hourly sampling |
| horizon | 21–60 days from first start to end of second visit |
| terms | 5 for M2, S2, N2, K1 and O1, or 8 to add P1, K2 and Q1 |
| outage | false for intact sampling, true to also test one 12-hour loss starting at 00 or 12 UTC, or "hourly" to test all whole-hour starts within either visit |

Station IDs are 9410230 (La Jolla), 8724580 (Key West) and 8658120 (Wilmington). The station is used only for replay. The report verifier recomputes the design for the stated configuration and compares against the bundled station. It checks numerical consistency, without authenticating provenance. A gap index of −1 means no loss. Otherwise it indexes the concatenated scheduled observations from zero, excluding the time away. Each pair of mirror gaps is represented by the earlier one when identifying the worst loss.

## Reproduce the evidence

The [technical report](REPORT.md) explains the objective, comparisons and failure modes. See [acceptance criteria](ACCEPTANCE.md), [data sources](NOTICE.md) and [MIT licence](LICENSE).

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements-test.txt
PYTHON=.venv/bin/python sh tests/run.sh
```

For browser tests install the pinned dev dependencies with `npm ci --ignore-scripts`. Supply Chromium at `/usr/bin/chromium` or set `CHROMIUM`. To include all model, horizon and outage combinations plus subpath tests, run the following on Linux.

```sh
FULL=1 BROWSER_TESTS=1 PYTHON=.venv/bin/python sh tests/run.sh
```

The full suite takes longer than the default search. Tests write to `preview/` by default. Timing and RSS depend on the machine. To check the NOAA extract against the provider again, run `python3 -B tests/observations.py > regenerated.json` and `cmp gauges.json regenerated.json`. Only this refresh needs network access after setup. Provider revisions can change the result.

## 简体中文

潮位计只能工作八天，连续记录和分两次布放，对分潮系数稳定性的影响可能相差很大。默认案例以首次布放为第 0 天，两次各 4 天，60 天内结束。在保留数据受到均方根 10 毫米扰动时，连续观测允许单个分潮的正余弦系数对移动 1,273.85 毫米。第二次从第 42 天开始，最坏位移降至 38.61 毫米。

用 Node 22.12 或更新版本执行 `node cli.mjs` 即可离线复现。网页右上角可切换中文。用滑块或方向键查看其他日期，展开最下方的说明查看达到上限的扰动。日历只调整日期标签。CSV 汇总全部候选，JSON 包含完整情景、扰动与三种方案的回放。下载后运行 `node cli.mjs --verify 文件名.json` 复核。

试试每次 3 天、期限 22 天、5 个分潮。考虑一次 12 小时缺测时，从每天两个固定起点改为任意整点，推荐日会从 D+10 变为 D+19，但改善仅约 0.008 毫米。

回放采用 NOAA 三个站的真实逐小时潮位，留出 2024 年 3 月 1–7 日评估。系数最稳的方案在 48 组比较中只有 9 组预测误差低于最晚布放。实际海况、仪器漂移、模型遗漏和部署成本均可能改变决策。**仅供研究，严禁用于导航、安全决策或业务预报。** 上方提供静态服务、完整测试和数据复核命令。
