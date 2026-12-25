"""Offline editorial review and atomic generation of the preview index."""
import argparse
from collections import Counter
import json
from collect_previews import AUDIT, DATA, HOLD, key, read, save, now


def release(row, rec, previous, reviewed):
    name, url = row[0], row[7]
    if (rec['id'], rec['url']) != (name, url):
        raise ValueError('checkpoint mismatch')
    if rec.get('stage') == 'robots' and rec['status'] == 'nonhtml':
        rec['status'] = 'deferred'
    if name in HOLD:
        rec.pop('candidate', None)
        rec.pop('imageCandidate', None)
        rec.update(status='editorial', reason='sensitive review')
    status = rec['status']
    out = dict(id=name, url=url)
    if status in ('editorial', 'deferred'):
        out['status'] = 'unchecked'
    elif status in ('policy', 'blocked'):
        out['status'] = 'restricted'
    elif status in ('network', 'timeout', 'http_error', 'nonhtml', 'unsafe'):
        out['status'] = 'unavailable'
    elif status in ('ok', 'pending', 'missing'):
        out.update(status=status, fetchedAt=rec['fetchedAt'])
        if status == 'pending':
            title = rec.get('candidate')
            if title and (name in reviewed or (previous.get('url') == url and previous.get('title') == title)):
                out['title'] = title
                rec['titleDecision'] = 'factual name reviewed'
        elif status == 'ok' and rec.get('stage') == 'manual' and rec.get('terms'):
            out.update(title=rec['title'], description=rec['description'])
        elif status != 'missing':
            raise ValueError('missing review evidence')
    else:
        raise ValueError('unknown status')
    if rec.get('stage') == 'manual':
        rec['basis'] = ('NASA title and attributed short excerpt, no image rights assumed'
                        if status == 'ok' else 'No target tags. No third-party content displayed.')
    if name == 'osm' and url == 'https://www.openstreetmap.org/':
        rec.update(terms='https://www.openstreetmap.org/copyright',
                   basis='ODbL covers map data. No preview image or prose permission inferred.')
    rec['display'] = out['status']
    rec['termsReview'] = 'see cited source' if rec.get('terms') else 'reuse unverified'
    rec['imageDecision'] = 'not downloaded; no approved asset'
    return out


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--approve-title', nargs='+', default=[])
    parser.add_argument('--write', action='store_true', help='replace previews.json only after full coverage')
    args = parser.parse_args()
    rows = read(DATA/'catalog.json')['entries']
    previous = {x['id']: x for x in read(DATA/'previews.json')}
    if len({r[0] for r in rows}) != len(rows):
        parser.error('duplicate catalog IDs')
    reviewed = set(args.approve_title)
    report, public = [], []
    for row in rows:
        path = key(row)
        if not path.exists():
            continue
        rec = read(path)
        item = release(row, rec, previous.get(row[0], {}), reviewed)
        if row[0] in reviewed and item.get('title'):
            reviewed.remove(row[0])
        if rec['status'] == 'editorial' and args.write:
            save(path, rec)
        report.append(rec)
        public.append(item)
    if reviewed:
        parser.error('unavailable title IDs: ' + ', '.join(sorted(reviewed)))
    summary = dict(catalog=len(rows), checked=len(report), urls=len({x['url'] for x in report}),
                   robotsChecked=sum(bool(x['robots']) and x['stage'] != 'manual' for x in report),
                   pageAttempt=sum(x['pageAttempt'] for x in report),
                   manual=sum(x['stage'] == 'manual' for x in report),
                   detected=sum(bool(x.get('tags')) for x in report),
                   tags=Counter(tag for x in report for tag in x.get('tags', [])),
                   status=Counter(x['status'] for x in report),
                   display=Counter(x['status'] for x in public),
                   titles=sum(bool(x.get('title')) for x in public),
                   descriptions=sum(bool(x.get('description')) for x in public), images=0)
    print(json.dumps(summary, indent=2))
    if args.write:
        if len(report) != len(rows):
            parser.error('incomplete, run --new first')
        save(AUDIT/'report.json', dict(generatedAt=now(), summary=summary, entries=report))
        save(DATA/'previews.json', public, 0o644)


if __name__ == '__main__':
    main()
