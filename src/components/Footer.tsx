import Link from 'next/link';
import BrandMark from './BrandMark';
import { CATEGORIES } from '@/lib/categories';

export default function Footer() {
  return (
    <footer className="site-footer">
      <div className="container footer-grid">
        <div className="footer-about">
          <Link className="brand" href="/"><BrandMark /><span>OpenArchive</span></Link>
          <p className="footer-tagline">
            Keep knowledge alive: every link preserved, every source verifiable. Free for everyone, with no ads and no trackers.
          </p>
        </div>
        <nav aria-labelledby="footer-explore">
          <h2 id="footer-explore">Explore</h2>
          <ul>
            {CATEGORIES.map((c) => (
              <li key={c.slug}><Link href={`/library/${c.slug}`}>{c.name}</Link></li>
            ))}
          </ul>
        </nav>
        <nav aria-labelledby="footer-tools">
          <h2 id="footer-tools">Tools</h2>
          <ul>
            <li><Link href="/collections">Collections</Link></li>
            <li><Link href="/archive">Archive a page</Link></li>
            <li><Link href="/link-doctor">Link Doctor</Link></li>
            <li><Link href="/upload">Upload</Link></li>
            <li><Link href="/api/v1" prefetch={false}>Developer API</Link></li>
            <li><Link href="/help">Help &amp; FAQ</Link></li>
          </ul>
        </nav>
        <nav aria-labelledby="footer-info">
          <h2 id="footer-info">About</h2>
          <ul>
            <li><Link href="/about">About us</Link></li>
            <li><Link href="/contact">Contact</Link></li>
            <li><Link href="/terms">Terms</Link></li>
            <li><Link href="/privacy">Privacy</Link></li>
            <li><Link href="/copyright">Copyright</Link></li>
          </ul>
        </nav>
      </div>
      <div className="container footer-bottom">
        <span>© {new Date().getFullYear()} OpenArchive · Folk Valley</span>
        <span>Content is shared under the licence shown on each item.</span>
      </div>
    </footer>
  );
}
