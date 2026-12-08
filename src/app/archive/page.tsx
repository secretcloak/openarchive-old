import type { Metadata } from 'next';
import Link from 'next/link';
import Icon from '@/components/Icon';
import { SnapshotGrid } from '@/components/SnapshotCard';
import { formatCount } from '@/lib/library';
import { getCurrentUser } from '@/lib/server/dal';
import { counts, recentSnapshots } from '@/lib/server/archive';
import CaptureForm from './CaptureForm';

export const metadata: Metadata = {
  title: 'Web Archive',
  description: 'Save a dated copy of any public web page, browse its history and compare versions.',
};
export const dynamic = 'force-dynamic';

const STEPS = [
  { icon: 'link', title: 'Paste an address', text: 'Any public web page. We check it is safe and that the site allows archiving.' },
  { icon: 'archive', title: 'We take a copy', text: 'A real browser loads the page and saves its text, styles, images and a screenshot.' },
  { icon: 'shield', title: 'Cite it forever', text: 'Every copy gets a permanent, dated link and a SHA-256 fingerprint.' },
];

export default async function ArchivePage({ searchParams }: PageProps<'/archive'>) {
  const [user, recent, totals, sp] = await Promise.all([getCurrentUser(), recentSnapshots(8), counts(), searchParams]);
  const initialUrl = typeof sp.url === 'string' ? sp.url : '';
  return (
    <>
      <section className="hero hero-archive">
        <div className="container">
          <span className="eyebrow"><span className="dot" /> Web Archive</span>
          <h1>Save the web <em>before it changes</em>.</h1>
          <p className="hero-lead">
            Links break and pages change. Take a dated copy of any public page, see how it looked at any moment, and compare
            versions word by word.
          </p>
          <CaptureForm initialUrl={initialUrl} signedIn={!!user} />
          <form className="url-lookup" action="/web" method="get" role="search">
            <label htmlFor="lookup">Or look up an address in the archive</label>
            <div>
              <input id="lookup" name="url" type="search" placeholder="example.com/page" />
              <button type="submit" className="btn btn-secondary"><Icon name="search" /> Find copies</button>
            </div>
          </form>
          {totals.snapshots > 0 && (
            <div className="hero-stats">
              <div><strong>{formatCount(totals.snapshots)}</strong><span>saved copies</span></div>
              <div><strong>{formatCount(totals.pages)}</strong><span>pages</span></div>
              <div><strong>{formatCount(totals.sites)}</strong><span>websites</span></div>
            </div>
          )}
        </div>
      </section>

      <section className="section container" aria-labelledby="how-heading">
        <div className="section-head"><h2 id="how-heading">How it works</h2></div>
        <ol className="feature-grid how-steps">
          {STEPS.map((s) => (
            <li key={s.title} className="feature">
              <span className="feature-icon"><Icon name={s.icon} /></span>
              <h3>{s.title}</h3>
              <p>{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="section container" aria-labelledby="doctor-heading">
        <div className="cta-band">
          <div>
            <h2 id="doctor-heading">Checking a whole bibliography?</h2>
            <p>Link Doctor checks every link in a reference list at once, finds the broken ones and points to their archived copies.</p>
          </div>
          <Link className="btn" href="/link-doctor">Open Link Doctor</Link>
        </div>
      </section>

      {recent.length > 0 && (
        <section className="section container" aria-labelledby="recent-captures">
          <div className="section-head"><h2 id="recent-captures">Recently archived</h2></div>
          <SnapshotGrid snaps={recent} />
        </section>
      )}
    </>
  );
}
