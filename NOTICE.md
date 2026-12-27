# Observations and frequencies

[gauges.json](gauges.json) is a derived extract of NOAA National Ocean Service, Center for Operational Oceanographic Products and Services (CO-OPS) hourly water levels. NOAA is the source of observations only. This research example is unaffiliated with NOAA. Never use the results for navigation, safety decisions or operational prediction.

- [NOAA CO-OPS Data API](https://api.tidesandcurrents.noaa.gov/api/prod/). Product hourly_height, time_zone gmt, units metric, datum MLLW (mean lower low water), format json, 20240101 to 20240331. Stations 9410230 La Jolla, 8724580 Key West and 8658120 Wilmington. Each array contains the first 1,608 consecutive hourly heights, rounded to millimetres, starting at 2024-01-01 00:00 UTC and ending at 2024-03-07 23:00 UTC. Each retained record had flags 0,0. No interpolation. See tests/observations.py in the source for exact requests. Raw responses are excluded.
- Data extract SHA-256 `a4d5258a4a7aceb61339fbd81e829a1874e5fe0c9368d79c6b4b651d06615857`. A future revision by the provider may change the regenerated file.
- Speeds in degrees per hour as returned by [CO-OPS metadata](https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations/9447130/harcon.json?units=metric). No station-specific amplitude or phase is used.
- [National Ocean Service information reuse](https://oceanservice.noaa.gov/about/disclaimer.html). Public observations and factual frequencies remain subject to their source terms. The [MIT licence](LICENSE) covers original software and documentation. No NOAA marks, charts or third-party runtime packages are bundled.

## 简体中文

潮位来自美国 NOAA CO-OPS 三个站的逐小时实测记录。已换算为相对于平均较低低潮位的毫米值，未插值。潮汐角速度来自 NOAA 的分潮元数据。软件计算的方案、扰动与回放均由本项目生成。仅供研究，请勿用于导航、安全决策或业务预报。
