/**
 * Link Doctor (FR-24): find links in pasted text, check them safely, and pair each with the
 * archived copy closest to a date.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { db, schema } from '@/db';
import { extractLinks, LINK_CHECK_MAX } from '@/lib/link-extract';
import { normalizeUrl } from '@/lib/archive-url';
import { toPublicUser } from '@/lib/server/auth';
import { archiveLinks, checkLink, checkLinks, nearestCopies, runLinkDoctor } from '@/lib/server/link-check';
import { POST as linkCheckApi } from '@/app/api/v1/link-check/route';
import { resetDb } from './helpers/db';

describe('finding links in text', () => {
  test('picks out http(s), www. and doi: links in order, without duplicates or trailing punctuation', () => {
    const text = `Smith (2020). Report. https://example.org/report.pdf.
      See also (https://example.org/a_(b)) and www.Example.com/about, plus doi:10.1000/xyz123;
      Again: http://example.org/report.pdf and ftp://files.example.org/x and mailto:a@b.c`;
    expect(extractLinks(text).map((l) => l.url)).toEqual([
      'https://example.org/report.pdf',
      'https://example.org/a_(b)',
      'https://www.example.com/about',
      'https://doi.org/10.1000/xyz123',
    ]);
  });

  test('ignores text without links', () => {
    expect(extractLinks('No links here, just example dot org.')).toEqual([]);
  });
});

// A small website that answers in every way a real one might
let site: Server;
let base: string;

beforeAll(async () => {
  process.env.ARCHIVE_ALLOW_PRIVATE_FOR_TESTS = '1';
  site = createServer((req, res) => {
    const path = req.url ?? '/';
    const send = (status: number, headers: Record<string, string> = {}) => { res.writeHead(status, headers); res.end(req.method === 'HEAD' ? undefined : 'body'); };
    if (path === '/ok') return send(200);
    if (path === '/gone') return send(410);
    if (path === '/missing') return send(404);
    if (path === '/error') return send(503);
    if (path === '/private') return send(403);
    if (path === '/no-head') return req.method === 'HEAD' ? send(405) : send(200);
    if (path === '/slash') return send(301, { location: '/slash/' });
    if (path === '/slash/') return send(200);
    if (path === '/old') return send(301, { location: '/new-home' });
    if (path === '/new-home') return send(200);
    if (path === '/deep/page') return send(302, { location: '/' });
    if (path === '/loop') return send(302, { location: '/loop' });
    if (path === '/') return send(200);
    return send(404);
  });
  await new Promise<void>((r) => site.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
});

afterAll(async () => {
  delete process.env.ARCHIVE_ALLOW_PRIVATE_FOR_TESTS;
  await new Promise((r) => site.close(r));
});

beforeEach(async () => {
  await resetDb();
});

describe('checking links', () => {
  test.each([
    ['/ok', 'ok', 200],
    ['/no-head', 'ok', 200],
    ['/slash', 'ok', 200],
    ['/old', 'moved', 200],
    ['/missing', 'broken', 404],
    ['/gone', 'broken', 410],
    ['/error', 'unreachable', 503],
    ['/private', 'restricted', 403],
  ] as const)('%s is %s', async (path, status, httpStatus) => {
    expect(await checkLink(base + path)).toMatchObject({ status, httpStatus });
  });

  test('a moved link reports where it leads, and a redirect to the home page is called out', async () => {
    expect(await checkLink(`${base}/old`)).toMatchObject({ status: 'moved', finalUrl: `${base}/new-home`, note: null });
    expect(await checkLink(`${base}/deep/page`)).toMatchObject({ status: 'moved', note: expect.stringContaining('home page') });
  });

  test('redirect loops stop after five hops', async () => {
    expect(await checkLink(`${base}/loop`)).toMatchObject({ status: 'broken', note: 'Too many redirects.' });
  });

  test('a site whose name does not exist is broken; a closed port is not responding', async () => {
    expect(await checkLink('http://no-such-site.invalid/')).toMatchObject({ status: 'broken', note: expect.stringContaining('no longer exists') });
    expect(await checkLink('http://127.0.0.1:1/')).toMatchObject({ status: 'unreachable' });
  });

  test('private and non-web addresses are refused outside tests', async () => {
    delete process.env.ARCHIVE_ALLOW_PRIVATE_FOR_TESTS;
    try {
      expect(await checkLink(`${base}/ok`)).toMatchObject({ status: 'invalid' });
      expect(await checkLink('http://169.254.169.254/latest/meta-data/')).toMatchObject({ status: 'invalid' });
      expect(await checkLink('http://intranet.local/')).toMatchObject({ status: 'invalid' });
      expect(await checkLink('ftp://example.org/')).toMatchObject({ status: 'invalid' });
    } finally {
      process.env.ARCHIVE_ALLOW_PRIVATE_FOR_TESTS = '1';
    }
  });
});

describe('archived copies', () => {
  const SHA = 'e'.repeat(64);
  const snap = (url: string, capturedAt: string) => {
    const n = normalizeUrl(url)!;
    return db.insert(schema.snapshots).values({
      url: n.url, urlKey: n.key, host: n.host, finalUrl: n.url, httpStatus: 200, title: 't', htmlSha256: SHA, capturedAt: new Date(capturedAt),
    });
  };

  beforeEach(async () => {
    await db.insert(schema.resources).values({ sha256: SHA, mime: 'text/html', sizeBytes: 1, storagePath: 'x', refcount: 3 });
    await snap(`${base}/missing`, '2023-01-10T00:00:00Z');
    await snap(`${base}/missing`, '2024-06-01T00:00:00Z');
    await snap(`${base}/missing`, '2025-03-01T00:00:00Z');
  });

  test('finds the copy closest to the chosen date and counts all copies', async () => {
    const key = normalizeUrl(`${base}/missing`)!.key;
    const near2024 = (await nearestCopies([key, 'nothing.example'], new Date('2024-05-01'))).get(key);
    expect(near2024).toMatchObject({ count: 3, capturedAt: new Date('2024-06-01T00:00:00Z') });
    const newest = (await nearestCopies([key], new Date())).get(key);
    expect(newest?.capturedAt).toEqual(new Date('2025-03-01T00:00:00Z'));
  });

  test('a broken link comes back with its archived copy', async () => {
    const [missing, ok] = await checkLinks(extractLinks(`${base}/missing ${base}/ok`), new Date('2023-01-01'));
    expect(missing).toMatchObject({ status: 'broken', copy: { count: 3, href: expect.stringMatching(/^\/archive\/20230110000000\//) } });
    expect(ok).toMatchObject({ status: 'ok', copy: null });
  });
});

describe('running a check', () => {
  const ctx = { userId: null, ip: '203.0.113.9' };

  test('explains when there is nothing to check or too much', async () => {
    await expect(runLinkDoctor('no links', ctx)).rejects.toThrow('No web links found');
    const many = Array.from({ length: LINK_CHECK_MAX + 1 }, (_, i) => `https://example.org/${i}`).join('\n');
    await expect(runLinkDoctor(many, ctx)).rejects.toThrow(`Found ${LINK_CHECK_MAX + 1} links`);
  });

  test('visitors can run ten checks an hour per network', async () => {
    for (let i = 0; i < 10; i++) await runLinkDoctor(`${base}/ok`, { ...ctx, ip: `203.0.113.${i + 1}` });
    await expect(runLinkDoctor(`${base}/ok`, ctx)).rejects.toMatchObject({ status: 429 });
  });

  test('members can archive the working links in one go, up to their daily quota', async () => {
    const [u] = await db.insert(schema.users).values({ username: 'maya', email: 'maya@example.org', passwordHash: 'x', status: 'active' }).returning();
    const urls = Array.from({ length: 12 }, (_, i) => `https://example.org/page-${i}`);
    const { queued, failed } = await archiveLinks(toPublicUser(u), urls);
    expect(queued).toHaveLength(10);
    expect(failed).toEqual([{ url: urls[10], message: expect.stringContaining('10 pages a day') }]);
    expect(await db.select().from(schema.captures)).toHaveLength(10);
  });

  test('the API answers JSON for a list of links', async () => {
    const req = (body: unknown, type = 'application/json') => new Request('http://localhost/api/v1/link-check', {
      method: 'POST', headers: { 'content-type': type }, body: JSON.stringify(body),
    });
    const res = await linkCheckApi(req({ urls: [`${base}/ok`, `${base}/gone`], at: '2024-01-01' }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toMatchObject({ count: 2, at: '2024-01-01T00:00:00.000Z', results: [{ status: 'ok' }, { status: 'broken', httpStatus: 410 }] });
    expect((await linkCheckApi(req({ urls: [] }))).status).toBe(422);
    expect((await linkCheckApi(req({ urls: ['x'] }, 'text/plain'))).status).toBe(415);
    expect((await linkCheckApi(req({ text: `${base}/ok`, at: 'soon' }))).status).toBe(422);
  });
});
