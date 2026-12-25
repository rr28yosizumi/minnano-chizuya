"""Offline preview of deltas. Publish only explicitly reviewed records."""
import argparse
from hashlib import sha256
import json
from urllib.parse import urlsplit
from collect_technology import c, DIR, SENSITIVE

OUTPUT = c.DATA/'technology.json'


def identity(row):
    return (row[0], sha256(row[7].encode()).hexdigest())


def source(url):
    u = urlsplit(url)
    if u.scheme == 'https' and not u.username and not u.password:
        return u._replace(query='',fragment='').geturl()


def draft(row, record):
    name, digest = identity(row)
    status = record['status']
    today = record['checkedAt'][:10]
    result = dict(id=name,urlHash=digest,date=today,status='unknown',facts=[])
    if name in SENSITIVE or status == 'excluded':
        result['status'] = 'outside'
        return result
    if status in ('outside','restricted'):
        result['status'] = status
    if status == 'outside':
        return result
    hints = set(record.get('signals',[]))
    facts = {}
    def add(tag,kind,url):
        if source(url):
            facts[tag] = dict(tag=tag,confidence='estimated',kind=kind,source=source(url))
    for level in ('style','script','call','frame','tiles'):
        for hint in sorted(hints):
            tag, kind = hint.split(':')
            if kind != level or (tag in ('d3','three') and kind != 'call'):
                continue
            if kind == 'tiles':
                tag += 'Data'
            add(tag,kind,row[7])
    host = urlsplit(row[7]).hostname
    if host == 'www2.wagmap.jp':
        add('wagmap','host',row[7])
    if host and host.endswith('.arcgis.com'):
        add('arcPlatform','host',row[7])
    for term,tag in [('ALANDIS','alandis'),('ArcGIS','arcPlatform'),('地理院タイル','gsiData')]:
        if term in row[5] and tag not in facts:
            add(tag,'catalog',row[8])
    result['facts'] = list(facts.values())
    return result


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--apply',nargs='+',metavar='ID')
    p.add_argument('--prune',action='store_true')
    args = p.parse_args()
    rows = c.read(c.DATA/'catalog.json')['entries']
    old = {(r['id'],r['urlHash']):r for r in c.read(OUTPUT)} if OUTPUT.exists() else {}
    output = []
    selected = set(args.apply or [])
    for row in rows:
        prior = old.get(identity(row))
        path = DIR/c.key(row).name
        if path.exists():
            record = c.read(path)
            if not prior or record['checkedAt'][:10] > prior['date']:
                candidate = draft(row,record)
                if prior != candidate:
                    if row[0] in selected:
                        # Never silently downgrade reviewed sources on a resurvey.
                        if prior and any(f['confidence']=='confirmed' for f in prior['facts']):
                            p.error('review confirmed sources separately: '+row[0])
                        prior = candidate
                    elif not args.apply and not args.prune:
                        print(json.dumps(candidate,ensure_ascii=False))
            selected.discard(row[0])
        if prior:
            output.append(prior)
    if selected:
        p.error('missing checks: '+', '.join(sorted(selected)))
    if args.apply or args.prune:
        c.save(OUTPUT,output,0o644)
    print('catalog',len(rows),'reviewed',len(output))


if __name__ == '__main__':
    main()
