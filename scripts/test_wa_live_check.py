import copy
import json
import unittest
from unittest.mock import patch
import wa_live_check as wa

HTML = '<main>National Planning Level 2027 Australian Government ' + 'body ' * 40 + '</main>'
NOW = '2027-01-03T09:17:00+08:00'


class Check(unittest.TestCase):
    def setUp(self):
        self.base = json.loads((wa.DATA/'latest.json').read_text())
        self.row = self.base['sources']['N']
        self.old = self.row['checkedAt']
        self.row.update(contentHash=wa.digest('N', HTML), etag='v1', lastModified='yesterday')

    def run_check(self, code, body='', headers=None):
        def get(url, sent):
            self.assertEqual(sent, {'If-None-Match': 'v1', 'If-Modified-Since': 'yesterday'})
            return code, headers or {}, body
        return wa.check('N', self.row, NOW, get)

    def test_conditional(self):
        self.run_check(304)
        self.assertEqual(self.row['checkedAt'], NOW)

    def test_normal(self):
        self.run_check(200, HTML.replace('body ', 'body  ') + '<footer>today</footer>')
        self.assertEqual(self.row['checkedAt'], NOW)
        self.assertEqual(self.row['reviewedAt'], self.old)

    def test_pending(self):
        change = self.run_check(200, HTML.replace('body', 'new text'))
        self.assertEqual(change['issueKey'], 'N-' + change['newHash'])
        self.assertEqual(change, self.run_check(200, HTML.replace('body', 'new text')))
        self.run_check(304)
        self.run_check(200, HTML)
        self.assertEqual(self.row['reviewState'], 'pending_review')
        self.assertEqual(self.row['checkedAt'], self.old)

    def test_errors(self):
        for code in (200, 503, 429, 403):
            self.row.pop('retryAt', None)
            self.run_check(code, '<main>login</main>', {'Retry-After': '120'})
            self.assertEqual(self.row['status'], str(code) if code != 200 else 'changed')
            self.assertEqual(self.row['checkedAt'], self.old)
            self.assertEqual(self.row['contentHash'], wa.digest('N', HTML))

    def test_merge(self):
        live = copy.deepcopy(self.base)
        live['sources']['N'].update(etag='new', lastModified='updated', reviewState='pending_review', checkedAt='2027-01-02T07:20:00Z')
        with patch.object(wa, 'stamp', side_effect=lambda s: wa.datetime.fromisoformat(s)):
            wa.merge(self.base, live)
        self.assertEqual(self.row['reviewState'], 'pending_review')
        self.assertEqual(self.row['checkedAt'], '2027-01-02T07:20:00Z')
        self.assertEqual(self.row['etag'], 'new')
        self.assertEqual(self.row['lastModified'], 'updated')
        live['revision'] = 'older'
        live['sources']['N']['checkedAt'] = None
        wa.merge(self.base, live)
        self.assertTrue(self.row['checkedAt'])

    def test_first_deploy_and_invalid(self):
        sitemap = '<urlset><loc>https://www.aussiewhvcompass.com/</loc></urlset>'
        wa.restore(self.base, wa.LIVE, lambda url, *_: (404, {}, '') if url == wa.LIVE
                   else (200, {}, sitemap))
        with patch.object(wa.time, 'sleep'), self.assertRaises(SystemExit):
            wa.restore(self.base, wa.LIVE, lambda url, *_: (404, {}, '') if url == wa.LIVE
                       else (200, {}, sitemap + 'wa-live.html'))
        self.assertEqual(self.row['checkedAt'], self.old)
        with patch.object(wa.time, 'sleep'), self.assertRaises(SystemExit):
            wa.restore(self.base, wa.LIVE, lambda *_: (200, {}, '{}'))

    def test_structure_and_incomplete(self):
        from http.client import IncompleteRead
        def broken(*args):
            raise IncompleteRead(b'')
        wa.check('N', self.row, NOW, broken)
        self.assertEqual(self.row['status'], 'unverified')
        self.assertEqual(self.run_check(200, HTML.replace('2027', '2028'))['diffType'], 'structure')
        self.assertEqual(self.row['reviewState'], 'pending_review')

    def test_missing_structure_and_short_read(self):
        from unittest.mock import Mock
        for body in ('<html></html>', '<main>New content</main>'):
            self.assertEqual(self.run_check(200, body)['diffType'], 'structure')
            self.assertEqual(self.row['checkedAt'], self.old)
        response = Mock(headers={'Content-Length': '500'})
        response.read.return_value = b'partial'
        with self.assertRaises(ValueError):
            wa.bounded_read(response)

    def test_allowlist(self):
        with self.assertRaises(ValueError):
            wa.request('https://example.org/', {})
        with self.assertRaises(ValueError):
            wa.Redirect(wa.LIVE).redirect_request(None, None, 302, '', {}, 'https://example.org/')


if __name__ == '__main__':
    unittest.main()
