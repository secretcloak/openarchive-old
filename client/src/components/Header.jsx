import { useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth.jsx';
import BrandMark from './BrandMark.jsx';
import Icon from './Icon.jsx';

export default function Header() {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [q, setQ] = useState('');

  function onSearch(e) {
    e.preventDefault();
    navigate(q.trim() ? `/search?q=${encodeURIComponent(q.trim())}` : '/search');
  }

  async function onLogout() {
    await logout();
    navigate('/');
  }

  return (
    <header className="site-header">
      <div className="container header-inner">
        <Link className="brand" to="/" aria-label="OpenArchive home">
          <BrandMark />
          <span>OpenArchive</span>
        </Link>
        {pathname !== '/' && (
          <form className="header-search" role="search" onSubmit={onSearch}>
            <label htmlFor="header-q" className="visually-hidden">Search the library</label>
            <Icon name="search" className="search-icon" />
            <input id="header-q" type="search" placeholder="Search the library" autoComplete="off"
              value={q} onChange={(e) => setQ(e.target.value)} />
            <button type="submit" className="btn-sm">Search</button>
          </form>
        )}
        <nav className="main-nav" aria-label="Main">
          <ul className="nav-list">
            <li><NavLink to="/search">Library</NavLink></li>
            <li><NavLink to="/archive">Web Archive</NavLink></li>
            {user ? (
              <>
                <li><NavLink to="/upload">Upload</NavLink></li>
                <li><NavLink to="/account">{user.displayName || user.username}</NavLink></li>
                <li><button type="button" className="link-button" onClick={onLogout}>Log out</button></li>
              </>
            ) : (
              <>
                <li><NavLink to="/login">Log in</NavLink></li>
                <li><Link className="btn btn-sm" to="/register">Join free</Link></li>
              </>
            )}
          </ul>
        </nav>
      </div>
    </header>
  );
}
