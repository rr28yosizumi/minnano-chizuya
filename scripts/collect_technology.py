"""Manual, offline by default. Inspect the catalog landing HTML only, never linked code."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
from collections import Counter
import re
from urllib.parse import urlsplit
import time

import collect_previews as c

DIR = c.AUDIT.parent / 'map-technology'
EXCLUDED = set("""maki-icons maplibre-tile-spec martin-tile-server planetiler tilemaker
cesium-3d-tiles-tools py3dtiles duckdb-web-shell quickmapservices mygeodata-converter
leaflet-tutorials maplibre-examples openlayers-examples deck-gl-examples mapbox-gl-examples
google-3d-maps-demos deck-gl-showcase plateau-sdk-library maplibre-rs loaders-gl
turf-js make-with-maplibre-demos mapconductor-react-samples
mapbox-storytelling prettymaps city2graph terra-draw
osm-josm osm-vespucci osm-streetcomplete osm-every-door osm-go-map""".split())
SENSITIVE = c.HOLD | set('cellmap-japan rm-akitabase-map earthcam sounddrop m0icr-wspr-watch geogen-german-surnames'.split())
FILES = {
    'leaflet': r'leaflet(?:-src)?', 'maplibre': r'maplibre-gl', 'mapbox': r'mapbox-gl',
    'ol': r'ol|OpenLayers', 'cesium': r'Cesium', 'deck': r'deck\.gl',
    'three': r'three(?:\.module)?', 'd3': r'd3(?:\.v\d+)?|d3-geo',
}
INIT = {
    'leaflet': r'\b(?:L\.map|new\s+L\.Map)\s*\(',
    'maplibre': r'\bnew\s+maplibregl\.Map\s*\(',
    'mapbox': r'\bnew\s+mapboxgl\.Map\s*\(',
    'google': r'\bnew\s+google\.maps\.Map\s*\(',
    'ol': r'\bnew\s+(?:ol|OpenLayers)\.Map\s*\(',
    'cesium': r'\bnew\s+Cesium\.(?:Viewer|CesiumWidget)\s*\(',
    'deck': r'\bnew\s+deck\.(?:DeckGL|Deck)\s*\(',
    'arcgis': r'\bnew\s+(?:MapView|SceneView)\s*\(',
    'd3': r'\bd3\.geo(?:Path|Mercator|Orthographic)\s*\(',
    'three': r'\bnew\s+THREE\.WebGLRenderer\s*\(',
}


class Signals(HTMLParser):
    def __init__(self):
        super().__init__()
        self.inline = False
        self.hints = set()

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        src = a.get('src') or ''
        if tag == 'script':
            self.inline = not src and (a.get('type') or '').lower() in ('', 'text/javascript', 'application/javascript', 'module')
        style = tag == 'link' and (a.get('rel') or '').lower() == 'stylesheet'
        if not style and tag not in ('script', 'iframe'):
            return
        u = urlsplit((a.get('href') if style else src) or '')
        host = u.hostname
        if tag == 'iframe':
            if host in ('www.google.com','maps.google.com') and u.path.startswith('/maps/embed'):
                self.hints.add('embed:frame')
            return
        if not style and host == 'maps.googleapis.com' and u.path == '/maps/api/js':
            self.hints.add('google:script')
        if not style and host == 'js.arcgis.com' and re.match(r'^/\d+\.\d+/', u.path):
            self.hints.add('arcgis:script')
        name = u.path.split('/')[-1]
        for key, pattern in FILES.items():
            extension = 'css' if style else 'js'
            if re.fullmatch(r'(?:'+pattern+r')(?:[-.]\d+(?:\.\d+)*)?(?:\.min)?\.'+extension, name, re.I):
                self.hints.add(key + (':style' if style else ':script'))
            if not style and re.search('/(?:'+pattern+r')@[\d.]+/', u.path, re.I) and name in ('index.min.js','dist.min.js'):
                self.hints.add(key+':script')

    def handle_endtag(self, tag):
        if tag == 'script':
            self.inline = False

    def handle_data(self, text):
        if not self.inline:
            return
        # Candidates only. Never save source, resource URLs, keys or script arguments.
        for key, pattern in INIT.items():
            if re.search(pattern, text):
                self.hints.add(key+':call')
        if 'tile.openstreetmap.org/' in text:
            self.hints.add('osm:tiles')
        if 'cyberjapandata.gsi.go.jp/xyz/' in text:
            self.hints.add('gsi:tiles')


def inspect_page(body, u):
    c.inspect(body, u)  # Reject challenge, incomplete header and robots restrictions.
    parser = Signals()
    parser.feed(body)
    return dict(signals=sorted(parser.hints))


def collect(row):
    name, url = row[0], row[7]
    prev = c.read(c.key(row))
    record = dict(id=name, robots=[], checkedAt=c.now(), status='unknown')
    if name in SENSITIVE or prev['status'] == 'editorial':
        record['status'] = 'excluded'
    elif name in EXCLUDED or urlsplit(url).hostname == 'github.com':
        record['status'] = 'outside'
    elif prev['status'] not in ('pending','missing','ok') or urlsplit(url).hostname in c.STOP:
        record['status'] = 'restricted'
    else:
        try:
            data = c.fetch(url, record, inspect_page)
            record.update(data, status='read')
        except c.Skip as e:
            record.update(status='restricted', reason=e.args[0])
        except (OSError, c.http.client.HTTPException, ValueError, AssertionError) as e:
            record.update(status='restricted', reason=type(e).__name__)
    c.save(DIR/c.key(row).name,record)
    return record['status']


def main():
    p = argparse.ArgumentParser()
    scope = p.add_mutually_exclusive_group(required=True)
    scope.add_argument('--new', action='store_true')
    scope.add_argument('--ids', nargs='+')
    scope.add_argument('--older-than', type=int)
    scope.add_argument('--report', action='store_true')
    args = p.parse_args()
    DIR.mkdir(mode=0o700, exist_ok=True)
    rows = c.read(c.DATA/'catalog.json')['entries']
    if args.ids and set(args.ids)-{r[0] for r in rows}:
        p.error('unknown ID')
    todo = []
    for row in rows:
        path = DIR/c.key(row).name
        for old in (path, c.key(row)):
            if old.exists():
                rec = c.read(old)
                if any(n == 429 or n >= 500 for n in [rec.get('http',0)] + [x.get('http',0) for x in rec.get('robots',[])]):
                    c.STOP.add(urlsplit(row[7]).hostname)
        if args.report or not c.key(row).exists() or (args.ids and row[0] not in args.ids):
            continue
        if path.exists() and (args.new or c.read(path)['status']=='restricted' or
                (args.older_than and time.time()-path.stat().st_mtime<86400*max(1,args.older_than))):
            continue
        todo.append(row)
    if todo:
        print('selected',len(todo),flush=True)
        with ThreadPoolExecutor(max_workers=5) as pool:
            for i,_ in enumerate(pool.map(collect,todo),1):
                if i%100==0:
                    print(i,c.REQUESTS,flush=True)
    records = [c.read(DIR/c.key(r).name) for r in rows if (DIR/c.key(r).name).exists()]
    print('requests',c.REQUESTS,Counter(x['status'] for x in records))
    if args.report:
        for x in records:
            if x.get('signals'):
                print(x['id'], *x['signals'])


if __name__=='__main__':
    main()
