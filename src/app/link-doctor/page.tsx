import type { Metadata } from 'next';
import Link from 'next/link';
import { LINK_CHECK_MAX } from '@/lib/link-extract';
import { getCurrentUser } from '@/lib/server/dal';
import LinkDoctor from './LinkDoctor';

export const metadata: Metadata = {
  title: 'Link Doctor: find broken links and archived copies',
  description: 'Paste a bibliography or reference list. Link Doctor checks every link, shows which are broken or moved, and links to the nearest archived copy.',
  alternates: { canonical: '/link-doctor' },
};

/** Link Doctor (FR-24): check a list of links and rescue the broken ones from the archive. */
export default async function LinkDoctorPage() {
  const user = await getCurrentUser();
  return (
    <div className="container">
      <header className="page-head">
        <span className="eyebrow"><span className="dot" /> Link Doctor</span>
        <h1>Find broken links before your readers do</h1>
        <p>
          Paste a bibliography, a reading list or any text with links. We check each one, tell you which are broken or have moved,
          and point you to the archived copy closest to the date you choose. Up to {LINK_CHECK_MAX} links at a time; nothing you paste is stored.
        </p>
      </header>
      <LinkDoctor signedIn={!!user} />
      <p className="muted small link-doctor-note">
        Checks come from our robot, <code>OpenArchiveBot</code>, and only ask each site for the page’s status, never its content.
        Developers can use the same check through the <Link href="/api/v1" prefetch={false}>API</Link>.
      </p>
    </div>
  );
}
