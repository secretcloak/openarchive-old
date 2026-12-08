'use client';

import Link from 'next/link';
import { useActionState, useId, useMemo, useState } from 'react';
import { useFormStatus } from 'react-dom';
import Icon from '@/components/Icon';
import Notice from '@/components/Notice';
import SubmitButton from '@/components/SubmitButton';
import { formatCaptureTime } from '@/lib/archive-url';
import { LINK_CHECK_MAX, extractLinks } from '@/lib/link-extract';
import type { LinkResult, LinkStatus } from '@/lib/server/link-check';
import { archiveLinksAction, checkLinksAction, type ArchiveState, type LinkDoctorState } from './actions';

// Kept in step with STATUS_LABELS on the server (that module is server-only)
const STATUS: Record<LinkStatus, { label: string; cls: string }> = {
  ok: { label: 'Working', cls: 'badge-approved' },
  moved: { label: 'Moved', cls: 'badge-pending' },
  broken: { label: 'Broken', cls: 'badge-rejected' },
  unreachable: { label: 'Not responding', cls: 'badge-overdue' },
  restricted: { label: 'Could not check', cls: 'badge-neutral' },
  invalid: { label: 'Not checkable', cls: 'badge-neutral' },
};
const ORDER: LinkStatus[] = ['broken', 'unreachable', 'moved', 'restricted', 'invalid', 'ok'];

const SAMPLE = `Berners-Lee, T. (1989). Information Management: A Proposal. https://www.w3.org/History/1989/proposal.html
Internet Archive. (n.d.). About the Wayback Machine. https://web.archive.org/about/
Zittrain, J., Albert, K., & Lessig, L. (2014). Perma: Scoping and addressing the problem of link and reference rot. doi:10.1017/S0261893914000028`;

function csv(results: LinkResult[]) {
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const head = ['url', 'status', 'http_status', 'final_url', 'note', 'archived_copy', 'archived_at', 'copies'];
  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  const rows = results.map((r) => [r.url, STATUS[r.status].label, r.httpStatus, r.finalUrl, r.note, r.copy ? origin + r.copy.href : '', r.copy?.capturedAt, r.copy?.count ?? 0]);
  return [head, ...rows].map((row) => row.map(esc).join(',')).join('\r\n');
}

function Checking({ count }: { count: number }) {
  const { pending } = useFormStatus();
  if (!pending) return null;
  return (
    <p className="link-doctor-progress" role="status">
      <span className="spinner" aria-hidden="true" /> Checking {count} {count === 1 ? 'link' : 'links'}… this can take up to a minute for slow sites.
    </p>
  );
}

/** Paste box, results table, CSV download and "archive the rest" (FR-24). */
export default function LinkDoctor({ signedIn }: { signedIn: boolean }) {
  const [state, action] = useActionState<LinkDoctorState, FormData>(checkLinksAction, {});
  const [archived, archive] = useActionState<ArchiveState, FormData>(archiveLinksAction, {});
  const [text, setText] = useState(state.text ?? '');
  const id = useId();
  const found = useMemo(() => extractLinks(text).length, [text]);
  const results = state.results;
  const counts = useMemo(() => {
    const c = new Map<LinkStatus, number>();
    for (const r of results ?? []) c.set(r.status, (c.get(r.status) ?? 0) + 1);
    return c;
  }, [results]);
  const toArchive = (results ?? []).filter((r) => !r.copy && (r.status === 'ok' || r.status === 'moved'));
  const broken = (results ?? []).filter((r) => r.status === 'broken' || r.status === 'unreachable');
  const rescued = broken.filter((r) => r.copy).length;

  const download = () => {
    const blob = new Blob([`﻿${csv(results ?? [])}`], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `link-doctor-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <>
      <form action={action} className="form-card link-doctor-form" noValidate>
        <div className="field">
          <label htmlFor={`${id}-text`}>Links or text with links</label>
          <textarea id={`${id}-text`} name="text" rows={9} required value={text} onChange={(e) => setText(e.target.value)}
            placeholder="Paste your bibliography, reference list or notes here" spellCheck={false}
            aria-describedby={`${id}-count`} aria-invalid={state.error ? true : undefined} />
          <p className="field-hint" id={`${id}-count`} aria-live="polite">
            {found === 0 ? <>No links found yet. <button type="button" className="link-button" onClick={() => setText(SAMPLE)}>Try an example</button></>
              : found > LINK_CHECK_MAX ? <span className="field-error">{found} links found; the limit is {LINK_CHECK_MAX} at a time.</span>
                : `${found} ${found === 1 ? 'link' : 'links'} found.`}
          </p>
        </div>
        <div className="link-doctor-row">
          <div className="field">
            <label htmlFor={`${id}-at`}>Find copies closest to <span className="optional">(optional)</span></label>
            <input id={`${id}-at`} name="at" type="date" defaultValue={state.at} aria-describedby={`${id}-at-hint`} />
            <p className="field-hint" id={`${id}-at-hint`}>For example the date you first cited the sources. Leave empty for the newest copy.</p>
          </div>
          <SubmitButton className="btn" pendingText="Checking…"><Icon name="link" /> Check links</SubmitButton>
        </div>
        <Checking count={found} />
        {state.error && <Notice kind="error">{state.error}</Notice>}
      </form>

      {results && (
        <section className="section link-results" aria-labelledby="results-heading">
          <div className="section-head">
            <div>
              <h2 id="results-heading">Results for {results.length} {results.length === 1 ? 'link' : 'links'}</h2>
              <p className="muted">
                {broken.length === 0 ? 'No broken links. ' : `${broken.length} broken or not responding${rescued ? `, ${rescued} of them with an archived copy you can link to instead` : ''}. `}
                {toArchive.length > 0 && `${toArchive.length} working ${toArchive.length === 1 ? 'link has' : 'links have'} no archived copy yet.`}
              </p>
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={download}><Icon name="download" /> Download CSV</button>
          </div>

          <ul className="chip-row link-summary" aria-label="Summary">
            {ORDER.filter((s) => counts.get(s)).map((s) => (
              <li key={s}><span className={`badge ${STATUS[s].cls}`}>{STATUS[s].label}: {counts.get(s)}</span></li>
            ))}
          </ul>

          <div className="table-wrap">
            <table className="link-table">
              <caption className="visually-hidden">Status of each link and its closest archived copy</caption>
              <thead><tr><th scope="col">Link</th><th scope="col">Status</th><th scope="col">Archived copy</th></tr></thead>
              <tbody>
                {results.map((r) => (
                  <tr key={r.url} className={`link-row link-${r.status}`}>
                    <td className="url-cell">
                      <a href={r.url} rel="noopener noreferrer nofollow" target="_blank">{r.url}</a>
                      {r.finalUrl && r.status === 'moved' && <span className="muted small">→ {r.finalUrl}</span>}
                      {r.note && <span className="muted small">{r.note}</span>}
                    </td>
                    <td><span className={`badge ${STATUS[r.status].cls}`}>{STATUS[r.status].label}</span>{r.httpStatus && <span className="muted small"> HTTP {r.httpStatus}</span>}</td>
                    <td>
                      {r.copy ? (
                        <>
                          <Link href={r.copy.href}>{formatCaptureTime(r.copy.capturedAt)}</Link>
                          <span className="muted small">{r.copy.count} {r.copy.count === 1 ? 'copy' : 'copies'} · <Link href={`/web?url=${encodeURIComponent(r.url)}`}>see all</Link></span>
                        </>
                      ) : r.status === 'ok' || r.status === 'moved' ? (
                        <Link href={`/archive?url=${encodeURIComponent(r.finalUrl ?? r.url)}`}>Archive now</Link>
                      ) : <span className="muted">None</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {toArchive.length > 0 && (
            <div className="side-card link-archive-all">
              {archived.queued || archived.failed ? (
                <div role="status">
                  <p><strong>{archived.queued?.length ?? 0} {archived.queued?.length === 1 ? 'page is' : 'pages are'} being archived.</strong> Follow them on <Link href="/account/captures">My archived pages</Link>.</p>
                  {archived.failed && archived.failed.length > 0 && (
                    <ul className="small">{archived.failed.map((f) => <li key={f.url}><span className="url-cell">{f.url}</span>: {f.message}</li>)}</ul>
                  )}
                </div>
              ) : signedIn ? (
                <form action={archive}>
                  {toArchive.map((r) => <input key={r.url} type="hidden" name="url" value={r.finalUrl ?? r.url} />)}
                  <p>Save the {toArchive.length} working {toArchive.length === 1 ? 'link' : 'links'} without a copy, so your citations keep working if they break later.</p>
                  {archived.error && <p className="field-error" role="alert">{archived.error}</p>}
                  <SubmitButton className="btn btn-accent" pendingText="Queuing…"><Icon name="archive" /> Archive {toArchive.length} {toArchive.length === 1 ? 'page' : 'pages'}</SubmitButton>
                </form>
              ) : (
                <p><Link href="/login?next=/link-doctor">Log in</Link> to archive the {toArchive.length} working {toArchive.length === 1 ? 'link' : 'links'} that have no copy yet.</p>
              )}
            </div>
          )}
        </section>
      )}
    </>
  );
}
