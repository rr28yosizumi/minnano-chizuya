"""Run python3 -B tests/preview_collection.py. No live requests."""
import sys
from pathlib import Path
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import collect_previews as c
from review_previews import release


class Collection(unittest.TestCase):
    def test_public_addresses(self):
        for address in ('127.0.0.1', '10.0.0.1', '192.168.0.1', '169.254.169.254',
                        '100.64.0.1', '192.0.2.1', '224.0.0.1', '240.0.0.1',
                        '::1', 'fd00::1', 'fe80::1', '::ffff:8.8.8.8', '2001:db8::1'):
            self.assertFalse(c.public(address), address)
        self.assertTrue(c.public('8.8.8.8'))
        for url in ('ftp://example.org', 'http://name@example.org/', 'http://127.1/',
                    'https://example.org:8080/', 'http://example.org/a%2ezip'):
            with self.assertRaises(c.Skip):
                c.check(url)

    def test_dns_and_redirect(self):
        url = 'https://example.org/map'
        with patch.object(c.socket, 'getaddrinfo', return_value=[
                (2, 1, 6, '', ('8.8.8.8', 443)), (2, 1, 6, '', ('10.0.0.2', 443))]):
            with self.assertRaises(c.Skip):
                c.request(c.check(url))
        with patch.object(c, 'request', side_effect=[(404, ''), (302, 'http://localhost/')]) as req:
            with self.assertRaises(c.Skip):
                c.fetch(url, {'robots': []})
            self.assertEqual(req.call_count, 2)

    def test_robots(self):
        for bot in ('*', 'GPTBot', 'ChatGPT-User', 'ChizuyaMetadata'):
            with self.assertRaises(c.Skip):
                c.rules('User-agent: '+bot+'\nDisallow: /data/*', '/data/test')
        self.assertEqual(c.rules('User-agent: *\nCrawl-delay: 4', '/'), 4)
        with self.assertRaises(c.Skip):
            c.rules('User-agent: *\nContent-Signal: ai-train=no', '/')

    def test_mapping_signals(self):
        from collect_technology import inspect_page
        page = c.check('https://example.org/map')
        def hints(html):
            return inspect_page('<head>'+html+'</head>', page)['signals']
        self.assertEqual(hints('<title>Leaflet MapLibre WebGL</title><script src="not-leaflet.js"></script>'), [])
        self.assertEqual(hints('<script>L.tileLayer("https://tile.openstreetmap.org/{z}")</script>'), ['osm:tiles'])
        self.assertEqual(hints('<link rel="stylesheet" href="mapbox-gl.css">'), ['mapbox:style'])
        self.assertEqual(hints('<script src="https://maps.googleapis.com/maps/api/js?key=private"></script>'), ['google:script'])
        self.assertEqual(hints('<script src="leaflet.js"></script><script src="leaflet.js"></script>'), ['leaflet:script'])
        self.assertEqual(hints('<script>new maplibregl.Map({})</script>'), ['maplibre:call'])

    def test_html(self):
        self.assertEqual(c.inspect('<head></head>')['status'], 'missing')
        for raw in ('<head>', '<title>Access denied</title></head>',
                    '<meta name="robots" content="noindex"></head>'):
            with self.assertRaises(c.Skip):
                c.inspect(raw)
        html = ('<meta property="og:description" content="private prose">'
                '<meta property="og:image" content="https://example.org/x.jpg">'
                '<meta property="og:title" content="&lt;script&gt;"></head>')
        self.assertEqual(c.inspect(html), {'status': 'pending',
                         'tags': ['og:description', 'og:image', 'og:title']})

    def test_image_candidate_stays_private(self):
        page = c.check('https://example.org/map')
        for value in ['https://example.org/x.svg', 'https://other.org/x.png', 'https://example.org/a.jpg?token=secret']:
            self.assertNotIn('imageCandidate', c.inspect('<meta property="og:image" content="'+value+'"></head>', page))
        data = c.inspect('<meta property="og:image" content="https://example.org/a.png"></head>', page)
        self.assertEqual(data['imageCandidate'], 'https://example.org/a.png')
        data.update(id='abc', url=page.geturl(), fetchedAt=c.now())
        self.assertNotIn('imageCandidate', release(['abc'] + [''] * 6 + [page.geturl()], data, {}, set()))

    def test_release(self):
        row = ['abc', '', '', '', '', '', '', 'https://example.org/']
        rec = dict(id='abc', url=row[7], status='pending', fetchedAt=c.now(),
                   candidate='Site', description='do not publish', image='private')
        out = release(row, rec, {}, set())
        self.assertFalse({'title', 'description', 'image'} & out.keys())
        self.assertEqual(release(row, rec, {}, {'abc'})['title'], 'Site')
        self.assertNotIn('title', release(row, rec, {'url': 'old', 'title': 'Site'}, set()))


if __name__ == '__main__':
    unittest.main()
