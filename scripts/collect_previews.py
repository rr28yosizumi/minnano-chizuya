"""Manual catalog-only metadata review. No JS, cookies, external assets or raw archives."""
import argparse
import concurrent.futures
import datetime as dt
import hashlib
import http.client
from html.parser import HTMLParser
import ipaddress
import json
import os
from pathlib import Path
import re
import socket
import ssl
import tempfile
import threading
import time
from urllib.parse import quote, unquote, urljoin, urlsplit

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'dist/data'
AUDIT = ROOT / '.git/preview-audit'
LIMIT = 131072
UA = 'ChizuyaMetadata/1.0 (OpenAI; public catalog preview review)'
HOLD = set("""sport-athlete-birthplaces provenance-online orodruin liveuamap world-monitor kaspersky hoodmaps-nyc osm-changeset-discussions-japan
queering-the-map fr24 marine adsb opensky airframes-coverage vesselfinder
osiris-intelligence global-fishing-watch earthcam oshimaland north-korea-missile-test-visualization
strava-global-heatmap skyvector sondehub-tracker 6529-validator-map cruisemapper flightaware
window-swap latest-osm-edits-per-tile osm-in-realtime show-me-the-way your-osm-heat-map
iicsm-ham-radio-world-map wandrer veloviewer-explorer-tiles runalyze-activity-heatmap
followboard-vcr-story-map openinframap raspberry-shake-stationview""".split())
LOCK = threading.Lock()
GATES = {}
NEXT = {}
ROBOTS = {}
STOP = set()
SEEN = {}
REQUESTS = 0
TLS = ssl.create_default_context()


def now():
    return dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')


def save(path, obj, mode=0o600):
    with tempfile.NamedTemporaryFile('w', encoding='utf8', dir=path.parent, delete=False) as f:
        json.dump(obj, f, ensure_ascii=False, indent=2)
        f.write('\n')
        os.fchmod(f.fileno(), mode)
    os.replace(f.name, path)


class Skip(Exception):
    pass


def check(url):
    if len(url) > 2048 or re.search(r'[\x00-\x20\\\x7f]', url):
        raise Skip('unsafe', 'URL')
    u = urlsplit(url)
    if (u.scheme not in ('https', 'http') or u.username is not None or
            u.port not in (None, 443 if u.scheme == 'https' else 80) or
            not u.hostname or not re.fullmatch(r'[a-z0-9.-]+\.[a-z]{2,63}', u.hostname)
            or u.hostname.endswith(('.local', '.internal', '.localhost', '.test', '.invalid', '.home.arpa', '.onion'))
            or re.search(r'(?i)(token|password|secret|api_key|signature|auth)=', u.query)):
        raise Skip('unsafe', 'authority or credentials')
    if re.search(r'(?i)\.(pdf|zip|exe|dmg|apk|csv|json|xml|pbf|kml|png|jpe?g|svg|gif|webp|mp4|js|wasm)$', unquote(u.path)):
        raise Skip('nonhtml', 'file extension')
    return u


def public(ip):
    a = ipaddress.ip_address(ip)
    if not a.is_global or a.is_unspecified or a.is_multicast or a.is_reserved or a.is_link_local or a.is_loopback:
        return False
    if a.version == 6:
        return (a in ipaddress.ip_network('2000::/3') and
                not any(a in ipaddress.ip_network(x) for x in
                        ('2001::/23', '2001:db8::/32', '2002::/16', '3fff::/20')))
    return not any(a in ipaddress.ip_network(x) for x in ('192.0.0.0/24', '192.88.99.0/24'))


def request(u, robots=False, head_only=True):
    global REQUESTS
    host = u.hostname
    port = 443 if u.scheme == 'https' else 80
    if host in STOP:
        raise Skip('blocked', 'host stopped')
    time.sleep(max(0, NEXT.get(host, 0) - time.monotonic()))
    addresses = socket.getaddrinfo(host + '.', port, type=socket.SOCK_STREAM)
    if not addresses or not all(public(r[4][0]) for r in addresses):
        raise Skip('unsafe', 'DNS')
    family, kind, proto, _, addr = sorted(addresses, key=lambda r: r[0] != socket.AF_INET)[0]
    with LOCK:
        if REQUESTS >= 4000:
            raise Skip('deferred', 'run limit')
        REQUESTS += 1
    deadline = time.monotonic() + 12
    client = http.client.HTTPConnection(host, port, timeout=7)
    sock = socket.socket(family, kind, proto)
    try:
        sock.settimeout(7)
        sock.connect(addr)
        client.sock = TLS.wrap_socket(sock, server_hostname=host) if port == 443 else sock
        path = quote(u.path or '/', safe="/%:@!$&'()*+,;=-._~")
        if u.query:
            path += '?' + quote(u.query, safe="/%?:@!$&'()*+,;=-._~")
        client.request('GET', path, headers={'User-Agent': UA, 'Accept-Encoding': 'identity',
                       'Accept': 'text/plain' if robots else 'text/html', 'Connection': 'close'})
        res = client.getresponse()
        status = res.status
        if status == 429 or status >= 500:
            STOP.add(host)
        if status in (301, 302, 303, 307, 308):
            dest = res.getheader('Location')
            if not dest:
                raise Skip('blocked', 'redirect')
            return status, dest
        if status != 200:
            return status, ''
        mime = res.getheader('Content-Type', '').split(';')[0].strip().lower()
        if (res.getheader('Content-Encoding', 'identity').lower() != 'identity' or
                res.getheader('Content-Disposition') or
                mime not in (('text/plain', 'text/markdown') if robots else ('text/html',))):
            raise Skip('nonhtml', 'unsupported response')
        if not robots and re.search('noai|noindex|nosnippet|noarchive|none', res.getheader('X-Robots-Tag', ''), re.I):
            raise Skip('policy', 'X-Robots-Tag')
        buf = bytearray()
        while len(buf) < LIMIT:
            if time.monotonic() > deadline:
                raise TimeoutError()
            part = res.read1(min(4096, LIMIT - len(buf)))
            if not part:
                break
            buf.extend(part)
            if head_only and not robots and re.search(br'</head\s*>|<body[\s>]', buf[-4108:], re.I):
                break
        if robots and len(buf) == LIMIT:
            raise Skip('deferred', 'robots size')
        return status, bytes(buf).decode('utf-8-sig', 'replace')
    finally:
        client.close()
        sock.close()
        NEXT[host] = time.monotonic() + 1.5


def rules(text, path):
    if '<html' in text.lower() or '\ufffd' in text:
        raise Skip('deferred', 'invalid robots')
    active = group = found = False
    delay = 0
    for line in text.splitlines():
        k, _, v = line.split('#')[0].partition(':')
        k, v = k.strip().lower(), v.strip()
        if k == 'user-agent':
            found = True
            if group:
                active = group = False
            active |= bool(re.search(r'\*|chizuya|openai|gpt|chatgpt|claude|anthropic|ccbot|ai[-_]?bot|google-extended|perplexity', v, re.I))
        elif k and active:
            group = True
            if k == 'crawl-delay':
                if not re.fullmatch(r'\d{1,4}(\.\d+)?', v) or float(v) > 10:
                    raise Skip('deferred', 'crawl delay')
                delay = max(delay, float(v))
            if k in ('request-rate', 'visit-time'):
                raise Skip('deferred', k)
            if k == 'content-signal' and re.search(r'ai-[\w-]+\s*=\s*no', v, re.I):
                raise Skip('policy', 'AI content signal')
            if k == 'disallow' and v:
                # Conservative glob matching, including both encoded and decoded paths.
                from fnmatch import fnmatchcase
                if '[' in v or len(v) > 500 or v.count('*') > 6:
                    raise Skip('deferred', 'complex robots')
                pattern = v[:-1] if v.endswith('$') else v + '*'
                if any(fnmatchcase(p, pat) for p, pat in [(path, pattern), (unquote(path), unquote(pattern))]):
                    raise Skip('policy', 'robots disallow')
    if not found and any(x.split('#')[0].strip() for x in text.splitlines()):
        raise Skip('deferred', 'unrecognized robots')
    return delay


def permitted(u, evidence):
    url = u.scheme + '://' + u.netloc + '/robots.txt'
    event = {'url': url}
    evidence.append(event)
    if url not in ROBOTS:
        try:
            ROBOTS[url] = request(check(url), True)
        except Exception:
            ROBOTS[url] = (0, '')
            raise
    code, body = ROBOTS[url]
    event['http'] = code
    if code in (404, 410):
        return
    if code != 200:
        raise Skip('blocked' if code in (401, 403, 429, 503) else 'deferred', 'robots unavailable')
    delay = rules(body, (u.path or '/') + ('?' + u.query if u.query else ''))
    NEXT[u.hostname] = max(NEXT.get(u.hostname, 0), time.monotonic() + delay)

class Head(HTMLParser):
    def __init__(self):
        super().__init__()
        self.og = set()
        self.titles = set()
        self.images = set()
        self.done = self.restricted = self.challenge = False

    def handle_endtag(self, name):
        if name == 'head':
            self.done = True

    def handle_starttag(self, name, attrs):
        if name == 'body':
            self.done = True
        if self.done or name != 'meta':
            return
        a = dict(attrs)
        key = (a.get('property') or a.get('name') or '').casefold()
        value = (a.get('content') or '').strip()
        if key in ('robots', 'gptbot', 'openai', 'chatgpt-user') and re.search('noai|noindex|none|nosnippet|noarchive', value, re.I):
            self.restricted = True
        if (a.get('http-equiv') or '').lower() == 'refresh':
            self.challenge = True
        if key.startswith('og:') and value:
            self.og.add(key if key in ('og:title', 'og:description', 'og:image', 'og:url') else 'og:other')
            if key == 'og:image':
                self.images.add(value)
            if key == 'og:title':
                self.titles.add(value)


def inspect(html, page=None):
    h = Head()
    h.feed(html)
    if h.restricted:
        raise Skip('policy', 'meta robots')
    if h.challenge or re.search(r'<title[^>]*>\s*(just a moment|access denied|403|404|sign in|captcha|attention required|login|ログイン|not found|page not found)|cf-chl-|verify you are human', html, re.I):
        raise Skip('blocked', 'challenge or interstitial')
    if not h.done:
        raise Skip('deferred', 'head incomplete')
    result = {'tags': sorted(h.og), 'status': 'pending' if h.og else 'missing'}
    # Record only a single same-host static candidate, never request the image.
    if page and len(h.images) == 1:
        value = next(iter(h.images))
        if (page.scheme == 'https' and len(value) <= 512 and
                value.startswith('https://' + page.hostname + '/') and
                re.fullmatch(r'(?:/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*)+\.(?:png|jpg|jpeg|webp)', value[8+len(page.hostname):])):
            result['imageCandidate'] = value
    if len(h.titles) == 1:
        title = next(iter(h.titles))
        if len(title) <= 90 and not re.search(r'[\x00-\x1f<>@\ufffd\u202a-\u202e\u2066-\u2069]|https?://|\d{7}', title):
            result['candidate'] = title
    return result


def gate(name):
    with LOCK:
        return GATES.setdefault(name, threading.Lock())


def fetch(url, record, inspect_page=None):
    for hop in range(4):
        u = check(url)
        key = u._replace(fragment='').geturl()
        with gate(u.hostname):
            if u.hostname in STOP:
                raise Skip('deferred', 'host stopped')
            if key in SEEN:
                record.update(stage='reused', robots=SEEN[key][1])
                return SEEN[key][0]
            record['stage'] = 'robots'
            permitted(u, record['robots'])
            record['stage'] = 'html'
            record['pageAttempt'] = True
            code, body = request(u, head_only=inspect_page is None)
            record['http'] = code
            if code == 200:
                data = (inspect_page or inspect)(body, u)
                data['fetchedAt'] = now()
                SEEN[key] = (data, record['robots'])
                return data
            if code not in (301, 302, 303, 307, 308):
                raise Skip('blocked' if code in (401, 402, 403, 407, 429, 451, 503) else 'http_error', 'HTTP ' + str(code))
            dest = urljoin(url, body)
            target = check(dest)
            if target.hostname.removeprefix('www.') != u.hostname.removeprefix('www.') or (u.scheme == 'https' and target.scheme != 'https'):
                raise Skip('deferred', 'redirect outside site')
            record.setdefault('redirects', []).append(target.hostname)
            url = dest
    raise Skip('deferred', 'redirect limit')


def key(row):
    return AUDIT / (hashlib.sha256((row[0] + '\n' + row[7]).encode()).hexdigest() + '.json')


def read(path):
    return json.loads(path.read_text(encoding='utf8'))


def collect(row):
    name, url = row[0], row[7]
    rec = dict(id=name, url=url, robots=[], pageAttempt=False, terms=None, stage='review')
    try:
        if name in HOLD or re.search(r'軍事|戦闘|個人情報|犯罪|ミサイル|艦船|戦場|個人名|紛争|事件現場|被害者|人名録', ' '.join(row)):
            raise Skip('editorial', 'sensitive review')
        if re.search(r'同意|要登録|ログインが必要|有料会員|認証が必要|転載禁止|自動取得禁止', row[6]):
            raise Skip('deferred', 'catalog caution')
        rec.update(fetch(url, rec))
    except Skip as e:
        rec['status'], rec['reason'] = e.args
    except (TimeoutError, socket.timeout):
        rec.update(status='timeout', reason='deadline')
    except (OSError, http.client.HTTPException, UnicodeError, ValueError, AssertionError) as e:
        rec.update(status='network', reason=type(e).__name__)
    rec['checkedAt'] = now()
    save(key(row), rec)
    return rec['status']


def run():
    p = argparse.ArgumentParser()
    scope = p.add_mutually_exclusive_group(required=True)
    scope.add_argument('--new', action='store_true')
    scope.add_argument('--ids', nargs='+')
    scope.add_argument('--older-than', type=int)
    args = p.parse_args()
    AUDIT.mkdir(mode=0o700, exist_ok=True)
    rows = read(DATA/'catalog.json')['entries']
    if args.ids and set(args.ids) - {row[0] for row in rows}:
        p.error('unknown ID')
    # Carry forward host-level load shedding on interrupted --new runs.
    if args.new:
        for row in rows:
            if key(row).exists():
                record = read(key(row))
                if any(code == 429 or code >= 500 for code in [record.get('http', 0)] + [r.get('http', 0) for r in record['robots']]):
                    STOP.add(urlsplit(row[7]).hostname)
    todo = []
    for row in rows:
        file = key(row)
        if args.ids and row[0] not in args.ids:
            continue
        if file.exists():
            old = read(file)
            if args.new or old['status'] in ('policy','blocked','editorial') or old.get('http') in (429,503):
                continue
            if args.older_than is not None and time.time() - file.stat().st_mtime < 86400 * max(1,args.older_than):
                continue
        todo.append(row)
    print('selected', len(todo), flush=True)
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        futures = [pool.submit(collect, row) for row in todo]
        for i, future in enumerate(concurrent.futures.as_completed(futures), 1):
            future.result()
            if i % 50 == 0 or i == len(todo):
                print('checked', i, 'requests', REQUESTS, flush=True)


if __name__ == '__main__':
    run()
