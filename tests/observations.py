"""Rebuild the offline extract from NOAA CO-OPS. stdout is a single JSON document."""
import datetime as dt
import json
from pathlib import Path
import sys
import urllib.request

STATIONS = [('9410230', 'La Jolla'), ('8724580', 'Key West'), ('8658120', 'Wilmington')]
URL = ('https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?begin_date=20240101'
       '&end_date=20240331&station={}&product=hourly_height&datum=MLLW'
       '&time_zone=gmt&units=metric&format=json')


def extract(station, name):
    if len(sys.argv) == 2:
        doc = json.loads((Path(sys.argv[1]) / (station + '.json')).read_bytes())
    else:
        with urllib.request.urlopen(URL.format(station), timeout=40) as response:
            doc = json.load(response)
    if doc['metadata']['id'] != station or doc['metadata']['name'] != name:
        raise ValueError('unexpected station')
    start = dt.datetime(2024, 1, 1)
    mm = []
    for i in range(67 * 24):
        row = doc['data'][i]
        if row['t'] != (start + dt.timedelta(hours=i)).strftime('%Y-%m-%d %H:%M') or row['f'] != '0,0':
            raise ValueError('unexpected timestamp or flags')
        mm.append(round(float(row['v']) * 1000))
    return dict(id=station, name=name, mm=mm)


print(json.dumps([extract(*station) for station in STATIONS], separators=(',', ':')))
