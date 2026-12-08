import { normalizeUrl, type NormalizedUrl } from './archive-url';

/** Most links one Link Doctor check takes (FR-24). */
export const LINK_CHECK_MAX = 50;

const URL_RE = /\bhttps?:\/\/[^\s<>"'`{}|\\^]+|\bwww\.[a-z0-9-]+(?:\.[a-z0-9-]+)+[^\s<>"'`{}|\\^]*/gi;
const DOI_RE = /\bdoi:\s*(10\.\d{4,9}\/[^\s<>"']+)/gi;

/** Drops punctuation that ends a sentence or closes a bracket the link did not open. */
function trimTail(raw: string): string {
  let s = raw.replace(/[.,;:!?'"’”]+$/, '');
  for (const [open, close] of [['(', ')'], ['[', ']']] as const) {
    while (s.endsWith(close) && s.split(open).length < s.split(close).length) s = s.slice(0, -1).replace(/[.,;:!?]+$/, '');
  }
  return s;
}

/**
 * Finds web links in pasted text such as a bibliography, reference list or document (FR-24):
 * http(s) addresses, "www." addresses and "doi:" identifiers, in order, without duplicates.
 */
export function extractLinks(text: string): NormalizedUrl[] {
  const found: { at: number; raw: string }[] = [];
  for (const m of text.matchAll(URL_RE)) found.push({ at: m.index ?? 0, raw: trimTail(m[0]) });
  for (const m of text.matchAll(DOI_RE)) found.push({ at: m.index ?? 0, raw: `https://doi.org/${trimTail(m[1])}` });
  found.sort((a, b) => a.at - b.at);
  const seen = new Set<string>();
  const out: NormalizedUrl[] = [];
  for (const f of found) {
    const n = normalizeUrl(f.raw);
    if (!n || seen.has(n.key)) continue;
    seen.add(n.key);
    out.push(n);
  }
  return out;
}
