import 'server-only';
import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { isIP, type LookupFunction } from 'node:net';
import { sql } from 'drizzle-orm';
import { db } from '@/db';
import { archiveHref, type NormalizedUrl } from '@/lib/archive-url';
import { BOT_NAME } from './robots';
import { env } from './env';
import { isBlockedIp } from './net-guard';
import { ArchiveError, submitCapture } from './archive';
import type { PublicUser } from './auth';
import { hit } from './rate-limit';
import { shortenIp } from './reports';
import { LINK_CHECK_MAX, extractLinks } from '@/lib/link-extract';

/**
 * Link Doctor (FR-24): checks whether each link in a list still works and finds the archived
 * copy closest to a chosen date. Requests go out with a lookup that refuses private and
 * reserved addresses at connection time (so DNS rebinding cannot reach the server's own
 * network), one redirect hop at a time, with short timeouts and no response bodies read.
 */

export type LinkStatus = 'ok' | 'moved' | 'broken' | 'unreachable' | 'restricted' | 'invalid';

export const STATUS_LABELS: Record<LinkStatus, { label: string; hint: string }> = {
  ok: { label: 'Working', hint: 'The page answered normally.' },
  moved: { label: 'Moved', hint: 'The link now leads somewhere else. Check it is still the same page.' },
  broken: { label: 'Broken', hint: 'The page or the whole site is gone.' },
  unreachable: { label: 'Not responding', hint: 'The site did not answer in time or had an error. It may be temporary.' },
  restricted: { label: 'Could not check', hint: 'The site refuses automated checks or needs a log-in.' },
  invalid: { label: 'Not checkable', hint: 'Not a public web address.' },
};

export type LinkResult = {
  url: string;
  status: LinkStatus;
  httpStatus: number | null;
  finalUrl: string | null;
  note: string | null;
  copy: { capturedAt: string; href: string; count: number } | null;
};

const TIMEOUT_MS = 8_000;
const MAX_REDIRECTS = 5;
const CONCURRENCY = 6;

const allowPrivate = () => process.env.NODE_ENV === 'test' && process.env.ARCHIVE_ALLOW_PRIVATE_FOR_TESTS === '1';

class Refused extends Error {}

/** DNS lookup that fails for any private, loopback, link-local or reserved address. */
const safeLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, '', 0);
    const list = addresses as unknown as LookupAddress[];
    if (!allowPrivate() && (list.length === 0 || list.some((a) => isBlockedIp(a.address)))) {
      return callback(Object.assign(new Refused('private address'), { code: 'EBLOCKED' }), '', 0);
    }
    if ((options as { all?: boolean }).all) return (callback as unknown as (e: null, a: LookupAddress[]) => void)(null, list);
    callback(null, list[0].address, list[0].family);
  });
};

type Hop = { status: number; location: string | null };

function request(u: URL, method: 'HEAD' | 'GET'): Promise<Hop> {
  return new Promise((resolve, reject) => {
    const lib = u.protocol === 'https:' ? https : http;
    const req = lib.request(u, {
      method,
      lookup: safeLookup,
      timeout: TIMEOUT_MS,
      headers: {
        'user-agent': `Mozilla/5.0 (compatible; ${BOT_NAME}/1.0; +${env.APP_URL}/about)`,
        accept: 'text/html,application/xhtml+xml,*/*;q=0.8',
      },
    }, (res) => {
      const location = res.headers.location ?? null;
      resolve({ status: res.statusCode ?? 0, location });
      res.destroy(); // the status is all we need; never download the body
    });
    req.on('timeout', () => req.destroy(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' })));
    req.on('error', reject);
    req.end();
  });
}

function checkTarget(u: URL): string | null {
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return 'Only http and https links can be checked.';
  if (u.username || u.password) return 'Links with a user name or password are not checked.';
  if (!allowPrivate()) {
    if (u.port && !['80', '443'].includes(u.port)) return 'Only the standard web ports can be checked.';
    const host = u.hostname.replace(/^\[|\]$/g, '');
    if (isIP(host) && isBlockedIp(host)) return 'Private network addresses are not checked.';
    if (/(^|\.)(localhost|local|internal|intranet|home\.arpa)$/i.test(host)) return 'Private network addresses are not checked.';
  }
  return null;
}

/** Checks one link, following redirects one hop at a time. */
export async function checkLink(url: string): Promise<Omit<LinkResult, 'copy'>> {
  let current: URL;
  try {
    current = new URL(url);
  } catch {
    return { url, status: 'invalid', httpStatus: null, finalUrl: null, note: 'This is not a valid address.' };
  }
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const refused = checkTarget(current);
    if (refused) return { url, status: hop === 0 ? 'invalid' : 'restricted', httpStatus: null, finalUrl: current.href, note: refused };
    let res: Hop;
    try {
      res = await request(current, 'HEAD');
      // Some servers do not support HEAD properly; ask again with GET
      if ([403, 404, 405, 501].includes(res.status)) res = await request(current, 'GET');
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code === 'EBLOCKED') return { url, status: hop === 0 ? 'invalid' : 'restricted', httpStatus: null, finalUrl: current.href, note: 'Leads to a private network address.' };
      if (code === 'ENOTFOUND') return { url, status: 'broken', httpStatus: null, finalUrl: hop ? current.href : null, note: 'The website’s name no longer exists.' };
      if (code === 'ETIMEDOUT') return { url, status: 'unreachable', httpStatus: null, finalUrl: hop ? current.href : null, note: 'No answer within 8 seconds.' };
      if (code === 'ECONNREFUSED') return { url, status: 'unreachable', httpStatus: null, finalUrl: hop ? current.href : null, note: 'The server refused the connection.' };
      if (code?.startsWith('ERR_TLS') || code?.includes('CERT')) return { url, status: 'unreachable', httpStatus: null, finalUrl: hop ? current.href : null, note: 'The site’s security certificate is not valid.' };
      return { url, status: 'unreachable', httpStatus: null, finalUrl: hop ? current.href : null, note: 'The connection failed.' };
    }
    if (res.status >= 300 && res.status < 400 && res.location) {
      try {
        current = new URL(res.location, current);
      } catch {
        return { url, status: 'broken', httpStatus: res.status, finalUrl: null, note: 'The site redirects to an invalid address.' };
      }
      continue;
    }
    const finalUrl = hop > 0 ? current.href : null;
    const s = res.status;
    if (s >= 200 && s < 300) {
      const moved = finalUrl !== null && !sameDocument(url, finalUrl);
      return { url, status: moved ? 'moved' : 'ok', httpStatus: s, finalUrl, note: moved && new URL(finalUrl).pathname === '/' && new URL(url).pathname !== '/' ? 'Redirects to the site’s home page, so the page itself is probably gone.' : null };
    }
    if (s === 404 || s === 410) return { url, status: 'broken', httpStatus: s, finalUrl, note: s === 410 ? 'The site says the page was removed.' : 'Page not found.' };
    if (s === 401 || s === 403 || s === 429 || s === 451) return { url, status: 'restricted', httpStatus: s, finalUrl, note: s === 401 ? 'Needs a log-in.' : s === 429 ? 'The site asked us to slow down.' : 'The site refused the check.' };
    if (s >= 500) return { url, status: 'unreachable', httpStatus: s, finalUrl, note: 'The site had a server error.' };
    return { url, status: 'broken', httpStatus: s, finalUrl, note: `Unexpected answer (HTTP ${s}).` };
  }
  return { url, status: 'broken', httpStatus: null, finalUrl: current.href, note: 'Too many redirects.' };
}

/** Same page apart from http→https, "www." and a trailing slash. */
function sameDocument(a: string, b: string) {
  const norm = (s: string) => {
    const u = new URL(s);
    return `${u.hostname.replace(/^www\./, '')}${u.pathname.replace(/\/$/, '')}${u.search}`;
  };
  return norm(a) === norm(b);
}

/** The archived copy of each page closest to a date, with how many copies exist. */
export async function nearestCopies(keys: string[], at: Date) {
  if (keys.length === 0) return new Map<string, { capturedAt: Date; url: string; count: number }>();
  const list = sql.join(keys.map((k) => sql`${k}`), sql`, `);
  const { rows } = await db.execute<{ url_key: string; url: string; captured_at: Date; count: number }>(sql`
    SELECT DISTINCT ON (s.url_key) s.url_key, s.url, s.captured_at,
           count(*) OVER (PARTITION BY s.url_key)::int AS count
    FROM snapshots s
    WHERE NOT s.hidden AND s.url_key IN (${list})
    ORDER BY s.url_key, abs(extract(epoch FROM s.captured_at - ${at.toISOString()}::timestamptz)), s.captured_at DESC`);
  return new Map(rows.map((r) => [r.url_key, { capturedAt: new Date(r.captured_at), url: r.url, count: Number(r.count) }]));
}

/** Runs tasks with at most `limit` in flight, keeping the input order in the output. */
async function pool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  }));
  return out;
}

/** Checks a list of links and pairs each with its nearest archived copy (FR-24). */
export async function checkLinks(links: NormalizedUrl[], at = new Date()): Promise<LinkResult[]> {
  const [checked, copies] = await Promise.all([
    pool(links, CONCURRENCY, (l) => checkLink(l.url)),
    nearestCopies(links.map((l) => l.key), at),
  ]);
  return checked.map((r, i) => {
    const c = copies.get(links[i].key);
    return {
      ...r,
      copy: c ? { capturedAt: c.capturedAt.toISOString(), href: archiveHref(c.capturedAt, c.url), count: c.count } : null,
    };
  });
}


export class LinkCheckError extends Error {
  constructor(message: string, public status = 422) {
    super(message);
  }
}

const CHECKS_PER_HOUR = { visitor: 10, member: 30 } as const;

/**
 * One Link Doctor run: finds the links in the pasted text, checks them and finds copies.
 * Rate-limited per account, or per network for visitors, because every check makes
 * outgoing requests on the user's behalf.
 */
export async function runLinkDoctor(text: string, ctx: { userId: number | null; ip: string; at?: Date }) {
  const links = extractLinks(text);
  if (links.length === 0) throw new LinkCheckError('No web links found. Paste text that contains addresses starting with http, https or www.');
  if (links.length > LINK_CHECK_MAX) {
    throw new LinkCheckError(`Found ${links.length} links. Please check up to ${LINK_CHECK_MAX} at a time by splitting the list.`);
  }
  const key = ctx.userId ? `links:u${ctx.userId}` : `links:${shortenIp(ctx.ip) ?? ctx.ip}`;
  const limit = ctx.userId ? CHECKS_PER_HOUR.member : CHECKS_PER_HOUR.visitor;
  if (!(await hit(key, limit, 3600_000)).allowed) {
    throw new LinkCheckError(`You can run ${limit} checks an hour${ctx.userId ? '' : ' without an account'}. Please try again later.`, 429);
  }
  const at = ctx.at && !Number.isNaN(ctx.at.getTime()) ? ctx.at : new Date();
  return { results: await checkLinks(links, at), at };
}

/** Queues captures for the given links under the member's daily quota; stops when it runs out. */
export async function archiveLinks(user: PublicUser, urls: string[]) {
  const queued: { url: string; captureId: number }[] = [];
  const failed: { url: string; message: string }[] = [];
  for (const url of urls.slice(0, LINK_CHECK_MAX)) {
    try {
      const { capture } = await submitCapture(user, url);
      queued.push({ url, captureId: capture.id });
    } catch (err) {
      if (!(err instanceof ArchiveError)) throw err;
      failed.push({ url, message: err.message });
      if (err.status === 429) break; // daily quota used up
    }
  }
  return { queued, failed };
}
