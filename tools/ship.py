#!/usr/bin/env python3
"""XRaySavvy one-command ship helper.

Run from anywhere:  python3 tools/ship.py <command> [options]
  status   Show the current build, how many commits are not pushed yet, and whether the live site matches.
  preview  Bump the build number + cache pins, run the tests, take iPhone screenshots, and make ONE commit. Never pushes.
  ship     Run the tests, push to GitHub (normal push, never force), then wait until xraysavvy.com shows the new build.
Output is kept short on purpose. See tools/SHIP.md for the beginner steps.
"""
import argparse, datetime as dt, glob, http.server, os, re, subprocess, sys, threading, time, urllib.request, functools
from zoneinfo import ZoneInfo

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
SITE = 'https://xraysavvy.com'
AUTHOR_NAME, AUTHOR_EMAIL = 'Surge7210', 'Surge7210@users.noreply.github.com'
MARKER_PAGES = ['index.html', 'upload.html']          # always bumped together (a unit test requires it)
SHARED_PIN = 'study-zen.js'                           # must equal the build marker on index.html + upload.html
MARKER_RE = re.compile(r'<!-- build:(\w+) -->')
BUILD_RE = re.compile(r'^(\d{8})([a-z])$')
FAST_E2E = ['library-flow', 'edit-flow', 'dup-flow', 'ambience-resume']
ALL_E2E = ['library-flow', 'edit-flow', 'dup-flow', 'ambience-resume', 'addq-flow', 'sata-flow', 'storage-flow', 'resume-flow', 'photos-flow']
VERIFY_DIR = '/workspace/my-decks-mockups/verify'
WIDTHS = '390,360,430'


class Fail(Exception):
    pass


def sh(args, cwd=None, check=True, timeout=900):
    p = subprocess.run(args, cwd=cwd or REPO, capture_output=True, text=True, timeout=timeout)
    if check and p.returncode != 0:
        raise Fail('%s failed: %s' % (' '.join(args[:3]), (p.stderr or p.stdout).strip()[-400:]))
    return p


def git(*a, **k):
    return sh(['git'] + list(a), **k)


def rd(rel):
    with open(os.path.join(REPO, rel), encoding='utf-8') as f:
        return f.read()


def wr(rel, txt):
    with open(os.path.join(REPO, rel), 'w', encoding='utf-8', newline='') as f:
        f.write(txt)


def head_text(rel):
    p = git('show', 'HEAD:' + rel, check=False)
    return p.stdout if p.returncode == 0 else ''


def marker(rel='upload.html'):
    m = MARKER_RE.search(rd(rel))
    return m.group(1) if m else None


def head_marker(rel='upload.html'):
    m = MARKER_RE.search(head_text(rel))
    return m.group(1) if m else None


def ahead_behind():
    p = git('rev-list', '--left-right', '--count', 'HEAD...@{u}', check=False)
    if p.returncode != 0:
        return None, None
    a, b = p.stdout.split()
    return int(a), int(b)


def dirty_tracked():
    out = git('status', '--porcelain', '--untracked-files=no').stdout
    return [l[3:].strip() for l in out.splitlines() if l.strip()]


def today_chi():
    return dt.datetime.now(ZoneInfo('America/Chicago')).strftime('%Y%m%d')


def next_build(cur):
    t = today_chi()
    m = BUILD_RE.match(cur or '')
    if m and m.group(1) == t:
        if m.group(2) == 'z':
            raise Fail('already at %sz, no letters left' % t)
        return t + chr(ord(m.group(2)) + 1)
    return t + 'a'


# ---------- live site ----------
def fetch(url, timeout=20):
    sep = '&' if '?' in url else '?'
    req = urllib.request.Request(url + sep + 'shipcb=%d' % time.time(), headers={'User-Agent': 'Mozilla/5.0 (ship.py)', 'Cache-Control': 'no-cache'})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.status, r.read().decode('utf-8', 'replace')


def live_markers():
    out = {}
    for pg in MARKER_PAGES:
        try:
            _, t = fetch(SITE + '/' + pg)
            m = MARKER_RE.search(t)
            out[pg] = m.group(1) if m else '?'
        except Exception as e:
            out[pg] = 'err(%s)' % str(e)[:30]
    return out


def local_pins(pg):
    return set(re.findall(r'src="(\./[^"]+\?v=[\w.-]+)"', rd(pg)))


# ---------- tests / e2e / screenshots ----------
def run_unit():
    files = sorted(glob.glob(os.path.join(REPO, 'tests', '*.test.js')))
    p = sh(['node', '--test'] + files, check=False)
    txt = p.stdout + p.stderr
    g = lambda k: int((re.search(r'ℹ %s (\d+)' % k, txt) or [0, 0])[1])
    res = (g('pass'), g('tests'), g('fail'))
    if p.returncode != 0 or res[2] or not res[1]:
        bad = [l.strip() for l in txt.splitlines() if l.strip().startswith('✖')][:6]
        raise Fail('unit tests FAILED %d/%d: %s' % (res[0], res[1], ' | '.join(bad)))
    return res


class Server:
    def __init__(self, root):
        class Q(http.server.SimpleHTTPRequestHandler):
            def log_message(self, *a, **k):
                pass
        self.srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Q, directory=root))
        self.url = 'http://127.0.0.1:%d' % self.srv.server_address[1]
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()

    def close(self):
        self.srv.shutdown()


def run_e2e(names, base, build):
    out = []
    for n in names:
        js = os.path.join(REPO, 'tools', 'e2e', n + '.js')
        if not os.path.exists(js):
            out.append((n, 'missing'))
            continue
        args = ['node', js, base + '/upload.html']
        if n == 'library-flow':
            args.append('--shots=' + os.path.join(VERIFY_DIR, 'ship-%s-e2e' % build) + '/')
        t = time.time()
        p = sh(args, check=False, timeout=400)
        txt = p.stdout + p.stderr
        ok, bad = len(re.findall(r'^PASS', txt, re.M)), re.findall(r'^FAIL.*', txt, re.M)
        out.append((n, '%d/%d' % (ok, ok + len(bad)), bad[:3], p.returncode, int(time.time() - t)))
    return out


def run_shots(base, build, pages):
    p = sh(['node', os.path.join(HERE, 'shots.js'), base, VERIFY_DIR, build, WIDTHS] + pages, check=False, timeout=400)
    if p.returncode != 0:
        raise Fail('screenshots failed: ' + (p.stderr or p.stdout)[-300:])
    files = [l.split('  PAGEERRORS')[0] for l in p.stdout.splitlines() if l.endswith('.png') or '.png ' in l]
    errs = [l for l in p.stdout.splitlines() if 'PAGEERRORS' in l]
    return files, errs


# ---------- bumping ----------
def bump_pins(changed, build):
    """Return list of 'file: old->new' edits. Skips pins already changed since HEAD."""
    edits = []
    pages = [f for f in os.listdir(REPO) if f.endswith(('.html', '.js')) and not f.startswith('preview-') and os.path.isfile(os.path.join(REPO, f))]
    targets = {c for c in changed if not c.startswith(('tests/', 'tools/', 'src/', 'supabase/'))}
    targets.add(SHARED_PIN)
    for tgt in sorted(targets):
        if tgt.endswith('.html'):
            continue
        pat = re.compile(r'(%s)\?v=([\w.-]+)' % re.escape(tgt))
        for pg in pages:
            txt = rd(pg)
            old_head = {m.group(2) for m in pat.finditer(head_text(pg))}
            new = []
            def sub(m):
                v = m.group(2)
                if tgt == SHARED_PIN and pg in MARKER_PAGES:
                    nv = build
                elif v in old_head or not old_head:
                    if BUILD_RE.match(v):
                        nv = build
                    elif v.isdigit():
                        nv = str(int(v) + 1)
                    else:
                        return m.group(0)
                else:
                    return m.group(0)       # already bumped since HEAD
                if nv != v:
                    new.append('%s %s:%s->%s' % (pg, tgt, v, nv))
                return m.group(1) + '?v=' + nv
            txt2 = pat.sub(sub, txt)
            if txt2 != txt:
                wr(pg, txt2)
                edits += new
    return edits


def bump_markers(changed, build):
    done = []
    pages = list(MARKER_PAGES) + [c for c in changed if c.endswith('.html') and c not in MARKER_PAGES and MARKER_RE.search(rd(c))]
    for pg in pages:
        txt = rd(pg)
        m = MARKER_RE.search(txt)
        if not m:
            continue
        if m.group(1) != build:
            wr(pg, MARKER_RE.sub('<!-- build:%s -->' % build, txt, count=1))
            done.append('%s:%s->%s' % (pg, m.group(1), build))
    return done


# ---------- commands ----------
def cmd_status(a):
    mk = marker()
    ah, bh = ahead_behind()
    if not a.no_fetch:
        git('fetch', '--quiet', check=False, timeout=60)
        ah, bh = ahead_behind()
    lm = live_markers()
    same = all(v == mk for v in lm.values())
    print('local build %s | ahead %s behind %s of origin | uncommitted: %s' % (mk, ah, bh, ', '.join(dirty_tracked()) or 'none'))
    print('live build %s | live %s local' % (', '.join('%s=%s' % kv for kv in lm.items()), 'MATCHES' if same else 'DIFFERS from'))
    if ah:
        print('NOTE: %d commit(s) not pushed yet' % ah)


def cmd_preview(a):
    start = time.time()
    if not a.no_pull:
        git('fetch', '--quiet', check=False, timeout=60)
        ah, bh = ahead_behind()
        if bh:
            if dirty_tracked():
                print('WARN: origin has %d new commit(s); skipped pull --rebase because you have uncommitted changes' % bh)
            else:
                p = git('pull', '--rebase', check=False, timeout=120)
                if p.returncode != 0:
                    git('rebase', '--abort', check=False)
                    print('WARN: pull --rebase failed (aborted, nothing changed): ' + (p.stderr or p.stdout).strip()[-150:])
                else:
                    print('pulled %d commit(s) with rebase' % bh)
    changed = dirty_tracked() + [f for f in (a.files or []) if f not in dirty_tracked()]
    changed = [c for c in changed if not c.endswith('.whl')]
    if not changed:
        raise Fail('nothing changed: edit the files first, or pass --files')
    cur = marker()
    already = cur != head_marker()
    build = cur if already else next_build(cur)
    mk = [] if already else bump_markers(changed, build)
    if already:
        mk = bump_markers(changed, build)
    pins = bump_pins(changed, build)
    print('build %s%s | markers: %d | pins: %s' % (build, ' (already bumped)' if already else '', len(mk), '; '.join(pins) or 'none'))
    unit = run_unit()
    print('unit %d/%d pass' % (unit[0], unit[1]))
    srv = Server(REPO)
    try:
        e2e = []
        if a.e2e != 'none':
            names = ALL_E2E if a.e2e == 'all' else FAST_E2E if a.e2e == 'fast' else [x.strip() for x in a.e2e.split(',')]
            e2e = run_e2e(names, srv.url, build)
            for r in e2e:
                if len(r) == 2:
                    print('e2e %s: %s' % r)
                else:
                    print('e2e %s: %s%s (%ds)' % (r[0], r[1], '' if r[3] == 0 else ' FAILED ' + ' | '.join(r[2]), r[4]))
            if any(len(r) > 2 and r[3] != 0 for r in e2e):
                raise Fail('e2e failed; nothing committed (bumps are still in your files)')
        shots = []
        if not a.no_shots:
            pages = a.pages or MARKER_PAGES
            shots, errs = run_shots(srv.url, build, pages)
            print('shots %d -> %s/ship-%s-<page>-<width>.png (widths %s)' % (len(shots), VERIFY_DIR, build, WIDTHS))
            for e in errs:
                print('WARN page error: ' + e[-160:])
    finally:
        srv.close()
    if a.no_commit:
        print('no-commit: files left bumped but NOT committed (undo: git checkout -- <files>)')
        return
    if not a.message:
        raise Fail('give --message "what changed" (or use --no-commit)')
    paths = sorted(set(changed + [p.split(' ')[0].split(':')[0] for p in mk] + [p.split(' ')[0] for p in pins]))
    paths = [p for p in paths if os.path.exists(os.path.join(REPO, p)) and not p.endswith('.whl')]
    git('add', '--', *paths)
    msg = 'Build %s: %s' % (build, a.message)
    git('-c', 'user.name=' + AUTHOR_NAME, '-c', 'user.email=' + AUTHOR_EMAIL, 'commit', '-q', '-m', msg, '--', *paths)
    h = git('rev-parse', '--short', 'HEAD').stdout.strip()
    ah, _ = ahead_behind()
    print('DONE build %s commit %s | ahead of origin: %s | files: %s | %ds | NOT pushed' % (build, h, ah, ' '.join(paths), time.time() - start))


def cmd_ship(a):
    if dirty_tracked():
        raise Fail('uncommitted changes: %s. Run preview first (or commit).' % ', '.join(dirty_tracked()))
    mk = marker()
    unit = run_unit()
    print('unit %d/%d pass | build %s' % (unit[0], unit[1], mk))
    git('fetch', '--quiet', check=False, timeout=60)
    ah, bh = ahead_behind()
    if bh:
        raise Fail('origin has %d commit(s) you do not have. Run: git pull --rebase  (then ship again)' % bh)
    if not ah:
        print('nothing to push (0 commits ahead)')
    elif a.dry_run:
        p = git('push', '--dry-run', 'origin', 'HEAD', check=False, timeout=120)
        print('DRY RUN: would push %d commit(s) to origin: %s' % (ah, (p.stderr + p.stdout).strip().replace('\n', ' | ')[-200:]))
        print('dry-run: not pushed, live check skipped')
        return
    else:
        p = git('push', check=False, timeout=180)
        if p.returncode != 0:
            raise Fail('push failed: ' + (p.stderr or p.stdout).strip()[-300:])
        print('pushed %d commit(s): %s' % (ah, git('rev-parse', '--short', 'HEAD').stdout.strip()))
    if a.dry_run:
        return
    deadline = time.time() + a.wait
    want = {pg: local_pins(pg) for pg in MARKER_PAGES}
    last = {}
    while True:
        last = live_markers()
        if all(v == mk for v in last.values()):
            ok = True
            for pg in MARKER_PAGES:
                try:
                    _, t = fetch(SITE + '/' + pg)
                    missing = [p for p in want[pg] if p not in t]
                    if missing:
                        ok = False
                        last[pg] += ' (pins missing: %s)' % missing[0]
                except Exception as e:
                    ok = False
            if ok:
                print('LIVE CONFIRMED: build %s on %s (index + upload, pins match)' % (mk, SITE))
                changed = git('diff', '--name-only', 'HEAD~1', 'HEAD').stdout.split()
                for f in [c for c in changed if c.endswith('.js') and not c.startswith(('tests/', 'tools/'))]:
                    try:
                        pin = re.search(re.escape(f) + r'\?v=([\w.-]+)', rd('upload.html') + rd('index.html'))
                        s, _ = fetch('%s/%s%s' % (SITE, f, '?v=' + pin.group(1) if pin else ''))
                        print('  %s -> HTTP %d' % (f, s))
                    except Exception as e:
                        print('  %s -> %s' % (f, str(e)[:60]))
                return
        if time.time() > deadline:
            raise Fail('not live after %ds; live now: %s (GitHub Pages can be slow, run status later)' % (a.wait, last))
        time.sleep(15)


def main():
    ap = argparse.ArgumentParser(prog='ship.py', description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--repo', help='repo folder (default: the repo this script lives in; used for testing on a copy)')
    sp = ap.add_subparsers(dest='cmd', required=True)
    s = sp.add_parser('status', help='show build, unpushed commits, and whether live matches')
    s.add_argument('--no-fetch', action='store_true', help='do not contact GitHub, use what git already knows')
    s.set_defaults(fn=cmd_status)
    p = sp.add_parser('preview', help='bump build + pins, run tests + screenshots, make one commit (never pushes)',
                      description='Edit your files first. This bumps the build number and cache pins, runs the unit tests, runs the browser checks, takes iPhone screenshots, then makes ONE commit. It never pushes.')
    p.add_argument('--message', '-m', help='what changed, in plain English (commit message becomes "Build <marker>: <message>")')
    p.add_argument('--files', nargs='*', help='changed files to treat as changed/commit (default: every modified tracked file)')
    p.add_argument('--pages', nargs='*', help='pages to screenshot (default: index.html upload.html)')
    p.add_argument('--e2e', default='fast', help='browser checks: fast (default), all, none, or a comma list like library-flow,edit-flow')
    p.add_argument('--no-shots', action='store_true', help='skip screenshots')
    p.add_argument('--no-commit', action='store_true', help='do everything except the commit (files stay bumped)')
    p.add_argument('--no-pull', action='store_true', help='skip git fetch / pull --rebase')
    p.set_defaults(fn=cmd_preview)
    q = sp.add_parser('ship', help='test, push (normal push, never force), wait until xraysavvy.com shows the build',
                      description='Only run this after the owner says "ship it".')
    q.add_argument('--dry-run', action='store_true', help='do everything except the real push')
    q.add_argument('--wait', type=int, default=300, help='seconds to wait for the live site (default 300)')
    q.set_defaults(fn=cmd_ship)
    a = ap.parse_args()
    global REPO
    if a.repo:
        REPO = os.path.abspath(a.repo)
    try:
        a.fn(a)
    except Fail as e:
        print('STOP: %s' % e)
        sys.exit(1)


if __name__ == '__main__':
    main()
