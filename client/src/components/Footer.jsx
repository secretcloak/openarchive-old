import { Link } from 'react-router-dom';
import BrandMark from './BrandMark.jsx';
import { CATEGORIES } from '../lib/categories.js';

export default function Footer() {
  return (
    <footer className="site-footer">
      <div className="container footer-grid">
        <div className="footer-about">
          <Link className="brand" to="/"><BrandMark /><span>OpenArchive</span></Link>
          <p className="footer-tagline">Keep knowledge alive: every link preserved, every source verifiable. Free for everyone, with no ads and no trackers.</p>
        </div>
        <nav aria-labelledby="footer-explore">
          <h2 id="footer-explore">Explore</h2>
          <ul>{CATEGORIES.map((c) => <li key={c.slug}><Link to={`/library/${c.slug}`}>{c.name}</Link></li>)}</ul>
        </nav>
        <nav aria-labelledby="footer-tools">
          <h2 id="footer-tools">Tools</h2>
          <ul>
            <li><Link to="/archive">Archive a page</Link></li>
            <li><Link to="/upload">Upload</Link></li>
            <li><a href="/api/v1">Developer API</a></li>
            <li><Link to="/help">Help &amp; FAQ</Link></li>
          </ul>
        </nav>
        <nav aria-labelledby="footer-about">
          <h2 id="footer-about">About</h2>
          <ul>
            <li><Link to="/about">About us</Link></li>
            <li><Link to="/contact">Contact</Link></li>
            <li><Link to="/terms">Terms</Link></li>
            <li><Link to="/privacy">Privacy</Link></li>
            <li><Link to="/copyright">Copyright</Link></li>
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
