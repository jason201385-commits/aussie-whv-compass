"""Compare approved WA sources without storing government HTML."""
import argparse
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
import hashlib
from http.client import HTTPException
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import build_opener, HTTPRedirectHandler, Request

DATA = Path(__file__).resolve().parents[1] / 'data/wa'
LIVE = 'https://www.aussiewhvcompass.com/data/wa/latest.json'
SITEMAP = LIVE.split('/data/')[0] + '/sitemap.xml'
AWST = timezone(timedelta(hours=8))
REQUIRED = {
    'J': ('specified work', 'regional australia', 'approved industries'),
    'P': ('student visa processing priorities', 'outside australia', 'inside australia'),
    'V': ('study visa statistics', 'temporary graduate', '.pdf'),
    'U': ('visitor visa statistics', 'working holiday maker', '.pdf'),
    'E': ('international student monthly summary', 'ytd', 'xlsx'),
    'N': ('national planning level', '2027', 'australian government'),
}


class Body(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []
        self.main = self.skip = 0
        self.schema = None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'input' and 'PageSchemaHiddenField' in attrs.get('id', ''):
            self.schema = attrs.get('value')
        if tag == 'main':
            self.main += 1
            self.skip = 0
        if tag in ('script', 'style', 'nav', 'footer', 'aside'):
            self.skip += 1
        if self.main and not self.skip and tag == 'a':
            href = attrs.get('href') or ''
            if 'readspeaker.com' not in href:
                self.parts.append(href)

    def handle_endtag(self, tag):
        if tag == 'main':
            self.main -= 1
        if tag in ('script', 'style', 'nav', 'footer', 'aside'):
            self.skip = max(0, self.skip - 1)

    def handle_data(self, data):
        if self.main and not self.skip:
            self.parts.append(data)


class StructureChange(ValueError):
    """An incomplete or redesigned page needs human review."""


def digest(key, html):
    parser = Body()
    parser.feed(html)
    if key == 'J' and parser.schema:
        # SharePoint renders the actual 417 tables from these blocks.
        try:
            for block in json.loads(parser.schema)['content']:
                parser.parts.append(str(block['text']))
                parser.feed('<main>' + block['block'] + '</main>')
        except (ValueError, TypeError, KeyError, IndexError):
            raise StructureChange(hashlib.sha256(parser.schema.encode()).hexdigest())
    text = ' '.join(' '.join(parser.parts).replace('\u200b', '').split())
    if len(text) < 180:
        # Never approve a shell. Use a stable failure fingerprint, not page chrome.
        marker = ('short-main' if text else 'missing-main') + ':' + key
        raise StructureChange(hashlib.sha256(marker.encode()).hexdigest())
    value = hashlib.sha256(text.encode()).hexdigest()
    if (key == 'J' and len(text) < 3000) or not all(
            word in text.lower() for word in REQUIRED[key]):
        raise StructureChange(value)
    return value


def allowed():
    return {s['id']: s['url'] for s in json.loads((DATA/'sources.json').read_text())
            if s['allowFetch'] is True and s['id'] in REQUIRED}


class Redirect(HTTPRedirectHandler):
    def __init__(self, target):
        self.target = target

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        # Only an exact approved endpoint may receive conditional headers.
        if newurl != self.target:
            raise ValueError('redirect')
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def request(url, headers, live=False):
    if live:
        registered = {s['url'] for s in json.loads((DATA/'sources.json').read_text())
                      if s['allowFetch'] is True and s['id'] in ('live', 'sitemap')}
        if url not in registered.intersection({LIVE, SITEMAP}):
            raise ValueError('live endpoint')
        headers = {**headers, 'User-Agent': 'AussieWHVCompass-Pages/1.0 (+https://www.aussiewhvcompass.com/)'}
    elif urlsplit(url).scheme != 'https' or url not in allowed().values():
        raise ValueError('url')
    target = url + ('?cb=' + str(time.time_ns()) if live else '')
    try:
        response = build_opener(Redirect(target)).open(Request(target, headers=headers), timeout=14)
    except HTTPError as exc:
        exc.close()
        return exc.code, exc.headers, ''
    with response:
        types = ('application/xml', 'text/xml') if url == SITEMAP else (
            'application/json' if live else 'text/html',)
        if response.headers.get_content_type() not in types:
            raise ValueError('type')
        data = bounded_read(response)
        return response.status, response.headers, data.decode('utf-8')


def bounded_read(response):
    length = response.headers.get('Content-Length')
    data = response.read(1600001)
    if len(data) > 1600000 or (length is not None and int(length) != len(data)):
        raise ValueError('size or incomplete response')
    return data


def stamp(s):
    dt = datetime.fromisoformat(s)
    if not dt.tzinfo or dt > datetime.now(AWST):
        raise ValueError('time')
    return dt


def baseline(row):
    # Earlier snapshots only stored the approved digest in contentHash.
    return row['baselineHash'] if 'baselineHash' in row else row['contentHash']


class UnsafeLiveState(ValueError):
    """Retrying could hide deployed protections."""


class BaselineRollback(UnsafeLiveState):
    """A deployed approval supersedes this revision's baseline."""


def merge(base, live):
    if live['schemaVersion'] != base['schemaVersion'] or not live['revision']:
        raise ValueError('schema')
    if not isinstance(live['revision'], str):
        raise ValueError('invalid revision')
    sources = live.get('sources')
    if not isinstance(sources, dict) or not sources:
        raise UnsafeLiveState('invalid live sources')
    # No per-source addition marker exists in this schema.
    missing = base['sources'].keys() - sources.keys()
    if missing:
        raise UnsafeLiveState(f'missing live sources: {sorted(missing)}')
    updates = {}
    for key, row in base['sources'].items():
        prev = sources[key]
        try:
            live_review = stamp(prev['reviewedAt'])
        except (KeyError, TypeError, ValueError) as exc:
            raise UnsafeLiveState(f'{key} invalid live reviewedAt') from exc
        repo_review = stamp(row['reviewedAt'])
        if live_review < repo_review:
            continue
        try:
            changed = prev['url'] != row['url'] or baseline(prev) != baseline(row)
        except KeyError as exc:
            raise UnsafeLiveState(f'{key} missing URL or baseline') from exc
        if changed:
            if live_review > repo_review:
                raise BaselineRollback(f'{key} baseline rollback blocked')
            continue
        if prev['reviewState'] not in ('approved', 'pending_review', 'link_only'):
            raise ValueError('state')
        newer = stamp(prev['checkedAt']) >= stamp(row['checkedAt'])
        for field in ('etag', 'lastModified'):
            if prev[field] is not None and not re.fullmatch(r'[ -~]{1,512}', prev[field]):
                raise ValueError('invalid validator')
        if prev.get('retryAt') and not datetime.fromisoformat(prev['retryAt']).tzinfo:
            raise ValueError('invalid retry time')
        if type(prev['failures']) is not int or prev['failures'] < 0:
            raise ValueError('invalid failure count')
        # A pending change or a halt may freeze checkedAt for many revisions.
        update = {'reviewedAt': prev['reviewedAt']}
        if newer:
            update.update({k: prev[k] for k in ('etag', 'lastModified', 'checkedAt', 'reviewState')})
        if newer or prev['status'] == '403' or prev.get('halted') or prev.get('retryAt'):
            update.update({k: prev[k] for k in ('status', 'retryAt', 'failures', 'halted')
                           if k in prev})
        if prev['reviewState'] != 'approved':
            update['reviewState'] = prev['reviewState']
        if 'pendingHash' in prev:
            update['pendingHash'] = prev['pendingHash']
        updates[key] = update
    for key, update in updates.items():
        base['sources'][key].update(update)


def restore(base, url, get=request):
    for attempt in range(2):
        try:
            code, _, body = get(url, {}, True)
            if code == 404 and base['revision'] == '2027-01-02.1':
                # Confirm the deployed site predates this page before bootstrapping.
                status, _, sitemap = get(SITEMAP, {}, True)
                if (status == 200 and '<urlset' in sitemap and '</urlset>' in sitemap
                        and '<loc>https://www.aussiewhvcompass.com/' in sitemap
                        and 'wa-live.html' not in sitemap):
                    return
            if code != 200:
                raise ValueError('live unavailable')
            live = json.loads(body)
            break
        except (HTTPException, OSError, ValueError, KeyError, TypeError):
            if attempt:
                raise SystemExit('Cannot validate previous WA state')
            time.sleep(1)
    # A second snapshot could omit protections already present in this one.
    try:
        merge(base, live)
    except UnsafeLiveState as exc:
        raise SystemExit(str(exc)) from exc
    except (ValueError, KeyError, TypeError) as exc:
        raise SystemExit('Cannot validate previous WA state') from exc


def fetch_source(get, url, headers):
    try:
        result = get(url, headers)
        if not 500 <= result[0] < 600:
            return result
    except (TimeoutError, URLError) as exc:
        if not isinstance(getattr(exc, 'reason', exc), TimeoutError):
            raise
    time.sleep(1)
    return get(url, headers)


def check(key, row, now, get=request):
    if row.get('halted') or row.get('status') == '403':
        return
    if row['reviewState'] == 'link_only' or not row.get('contentHash'):
        return
    if row.get('retryAt') and datetime.fromisoformat(now) < datetime.fromisoformat(row['retryAt']):
        return
    headers = {name: row[field] for name, field in
               [('If-None-Match', 'etag'), ('If-Modified-Since', 'lastModified')] if row.get(field)}
    try:
        code, meta, html = fetch_source(get, row['url'], headers)
        if code == 200:
            diff = 'body'
            try:
                new = digest(key, html)
            except StructureChange as exc:
                new, diff = str(exc), 'structure'
            if new != baseline(row):
                row.update(reviewState='pending_review', status='changed', pendingHash=new)
                return dict(sourceId=key, url=row['url'], newHash=new,
                            diffType=diff, issueKey=key + '-' + new)
            row.update(etag=meta.get('ETag'), lastModified=meta.get('Last-Modified'))
        elif code != 304 or not headers:
            row['status'] = str(code)
            row['failures'] = row.get('failures', 0) + 1
            if code == 403:
                row['halted'] = True
            if code == 429:
                delay = meta.get('Retry-After', '86400')
                until = (datetime.fromisoformat(now) + timedelta(seconds=int(delay))
                         if delay.isdigit() else parsedate_to_datetime(delay))
                row['retryAt'] = until.astimezone(AWST).isoformat()
            return
        row.update(status=str(code), failures=0)
        if row['reviewState'] == 'approved':
            row['checkedAt'] = now
    except (HTTPException, ValueError, KeyError, TypeError, OSError, OverflowError):
        row.update(status='unverified', failures=row.get('failures', 0) + 1)


def summarize(base):
    for section in base['sections'].values():
        rows = [base['sources'][k] for k in section['sources']]
        section['lastSuccessAt'] = min((r['checkedAt'] for r in rows), key=lambda x: x or '')
        for item in section['items']:
            row = base['sources'][item['sources'][0]['sourceId']]
            item.update(checkedAt=row['checkedAt'], reviewState=row['reviewState'])
        section['status'] = ('pending_review' if any(r['reviewState'] != 'approved' for r in rows)
                             else 'delayed' if any(r.get('failures') for r in rows) else 'approved')


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--merge-live-url', choices=[LIVE])
    p.add_argument('--check', action='store_true')
    p.add_argument('--out', type=Path, required=True)
    p.add_argument('--changes', type=Path, required=True)
    args = p.parse_args()
    base = json.loads((DATA/'latest.json').read_text())
    for row in base['sources'].values():
        row.setdefault('baselineHash', row['contentHash'])
    if args.merge_live_url:
        restore(base, args.merge_live_url)
    changes = []
    for key, row in base['sources'].items():
        start = time.monotonic()
        if args.check and allowed().get(key) == row['url']:
            change = check(key, row, datetime.now(AWST).isoformat(timespec='seconds'))
            if change:
                changes.append(change)
        print(key, row['status'], row['reviewState'], row['checkedAt'], round(time.monotonic()-start, 2))
    summarize(base)
    base['generatedAt'] = datetime.now(AWST).isoformat(timespec='seconds')
    args.out.write_text(json.dumps(base, ensure_ascii=False, indent=2) + '\n')
    args.changes.write_text(json.dumps(changes))


if __name__ == '__main__':
    main()
