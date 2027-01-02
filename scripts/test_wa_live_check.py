import copy
import json
import unittest
from unittest.mock import Mock, patch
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

    @patch.object(wa.time, 'sleep')
    def test_errors(self, sleep):
        for code in (200, 503, 429, 403):
            self.row.pop('retryAt', None)
            self.run_check(code, '<main>login</main>', {'Retry-After': '120'})
            self.assertEqual(self.row['status'], str(code) if code != 200 else 'changed')
            self.assertEqual(self.row['checkedAt'], self.old)
            self.assertEqual(self.row['contentHash'], wa.digest('N', HTML))

    def previous_revision(self):
        live = copy.deepcopy(self.base)
        live['revision'] = 'older'
        self.enterContext(patch.object(wa, 'stamp', side_effect=wa.datetime.fromisoformat))
        return live

    def test_cross_revision_pending(self):
        live = self.previous_revision()
        prev = live['sources']['N']
        change = wa.check('N', prev, NOW, lambda *_: (200, {}, HTML.replace('body', 'new text')))
        self.row['checkedAt'] = NOW
        wa.merge(self.base, live)
        self.assertEqual(self.row['reviewState'], 'pending_review')
        self.assertEqual(self.row['pendingHash'], change['newHash'])
        self.assertEqual(self.row['checkedAt'], NOW)

    def test_cross_revision_link_only(self):
        live = self.previous_revision()
        live['sources']['N']['reviewState'] = 'link_only'
        self.row['checkedAt'] = NOW
        wa.merge(self.base, live)
        self.assertEqual(self.row['reviewState'], 'link_only')
        get = Mock()
        wa.check('N', self.row, NOW, get)
        get.assert_not_called()

    def test_cross_revision_newer_check(self):
        live = self.previous_revision()
        live['sources']['N'].update(etag='new', lastModified='updated', checkedAt=NOW)
        wa.merge(self.base, live)
        self.assertEqual(self.row['checkedAt'], NOW)
        self.assertEqual(self.row['etag'], 'new')
        self.assertEqual(self.row['lastModified'], 'updated')

    def assert_invalid_live(self, live):
        expected = copy.deepcopy(self.base)
        get = Mock(side_effect=[(200, {}, json.dumps(live)), (200, {}, json.dumps(expected))])
        with self.assertRaises(SystemExit):
            wa.restore(self.base, wa.LIVE, get)
        get.assert_called_once()
        self.assertEqual(self.base, expected)

    def test_invalid_live_sources(self):
        live = self.previous_revision()
        for revision in ('older', self.base['revision']):
            for sources in ({}, [], None):
                with self.subTest(revision=revision, sources=sources):
                    self.assert_invalid_live(dict(live, revision=revision, sources=sources))

    def test_missing_source_rejected_for_any_revision(self):
        live = self.previous_revision()
        del live['sources']['J']
        live['sources']['N'].update(status='403', halted=True)
        self.assert_invalid_live(live)
        live['revision'] = self.base['revision']
        self.assert_invalid_live(live)

    def test_cross_revision_halt(self):
        for halt in ({'status': '403'}, {'halted': True}):
            with self.subTest(halt=halt):
                base = copy.deepcopy(self.base)
                live = self.previous_revision()
                live['sources']['N'].update(halt)
                wa.merge(base, live)
                get = Mock()
                wa.check('N', base['sources']['N'], NOW, get)
                get.assert_not_called()

    def test_cross_revision_rejects_older_baseline(self):
        live = self.previous_revision()
        self.row['reviewedAt'] = '2027-01-02T09:00:00+08:00'
        live['sources']['N'].update(baselineHash='a' * 64, contentHash='a' * 64,
                                    reviewedAt='2027-01-02T01:01:00+00:00', checkedAt=NOW,
                                    reviewState='pending_review', pendingHash='b' * 64,
                                    halted=True, status='403')
        expected = copy.deepcopy(self.base)
        get = Mock(side_effect=[(200, {}, json.dumps(live)), (200, {}, json.dumps(self.base))])
        with self.assertRaisesRegex(SystemExit, 'N baseline rollback'):
            wa.restore(self.base, wa.LIVE, get)
        get.assert_called_once()
        self.assertEqual(self.base, expected)

    def test_newer_live_review_without_content_hash_cannot_retry(self):
        live = self.previous_revision()
        row = live['sources']['N']
        row.update(reviewedAt=NOW, baselineHash='a' * 64)
        del row['contentHash']
        self.assert_invalid_live(live)
        del row['baselineHash']
        self.assert_invalid_live(live)

    def test_earlier_invalid_validator_cannot_mask_rollback(self):
        live = self.previous_revision()
        live['sources']['J']['etag'] = ''
        live['sources']['N'].update(reviewedAt=NOW, baselineHash='a' * 64)
        del live['sources']['N']['contentHash']
        self.assert_invalid_live(live)

    def test_invalid_validator_cannot_retry_away_newer_halt(self):
        live = self.previous_revision()
        live['sources']['J']['etag'] = ''
        live['sources']['N'].update(reviewedAt=NOW, status='403', halted=True)
        self.assert_invalid_live(live)

    def test_restore_retries_incomplete_json(self):
        live = self.previous_revision()
        live['sources']['N'].update(reviewedAt=NOW, status='403', halted=True)
        get = Mock(side_effect=[(200, {}, '{'), (200, {}, json.dumps(live))])
        with patch.object(wa.time, 'sleep'):
            wa.restore(self.base, wa.LIVE, get)
        self.assertTrue(self.row['halted'])
        self.assertEqual(self.row['reviewedAt'], NOW)

    def test_newer_live_review_with_same_hash(self):
        live = self.previous_revision()
        protection = dict(reviewedAt=NOW, status='403', halted=True,
                          reviewState='pending_review', pendingHash='b' * 64)
        live['sources']['N'].update(protection)
        self.row['checkedAt'] = NOW
        wa.merge(self.base, live)
        for field, value in protection.items():
            self.assertEqual(self.row[field], value, field)
        self.assertEqual(self.row['checkedAt'], NOW)

    def test_newer_live_review_with_changed_url(self):
        live = self.previous_revision()
        live['sources']['N'].update(reviewedAt=NOW, status='403', halted=True)
        live['sources']['N']['url'] += '/previous'
        self.assert_invalid_live(live)

    def test_cross_revision_reapproval(self):
        changed = {'baselineHash': 'a' * 64, 'contentHash': 'a' * 64}
        for approval in (changed, {**changed, 'reviewedAt': NOW}, {'reviewedAt': NOW},
                         {'url': self.row['url'] + '/new', 'reviewedAt': NOW}):
            with self.subTest(approval=approval):
                base = copy.deepcopy(self.base)
                live = self.previous_revision()
                live['sources']['N'].update(reviewState='pending_review', pendingHash='b' * 64,
                                            halted=True, status='403')
                base['sources']['N'].update(approval)
                expected = base['sources']['N'].copy()
                wa.merge(base, live)
                self.assertEqual(base['sources']['N'], expected)
                self.assertEqual(base['sources']['N']['reviewState'], 'approved')

    def test_changed_baseline_without_live_review_time(self):
        live = self.previous_revision()
        del live['sources']['N']['reviewedAt']
        live['sources']['N'].update(baselineHash='a' * 64, reviewState='pending_review')
        self.assert_invalid_live(live)

    def test_retry_once(self):
        for first in ((503, {}, ''), TimeoutError(), wa.URLError(TimeoutError())):
            with self.subTest(first=first), patch.object(wa.time, 'sleep') as sleep:
                get = Mock(side_effect=[first, (304, {}, '')])
                wa.check('N', self.row, NOW, get)
                sleep.assert_called_once_with(1)
                self.assertEqual(get.call_count, 2)
                self.assertEqual(self.row['checkedAt'], NOW)
        with patch.object(wa.time, 'sleep'):
            get = Mock(return_value=(500, {}, ''))
            wa.check('N', self.row, NOW, get)
            self.assertEqual(get.call_count, 2)
            self.assertEqual(self.row['failures'], 1)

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
