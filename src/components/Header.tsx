import { Heart, Menu, Search, ShoppingBag, UserRound } from 'lucide-react';
import { DarkToggle } from './ChromeWidgets';
import { Lang, LegacyRouteState } from '../types';
import { UI_COPY } from '../i18n';

interface HeaderProps {
  lang: Lang;
  announcementText: string;
  announcementBackground?: string;
  logo: string;
  cartCount: number;
  wishlistCount: number;
  onOpenSidebar: () => void;
  onOpenCart: () => void;
  onOpenSearch: () => void;
  onToggleLang: () => void;
  onNavigate: (route: LegacyRouteState) => void;
}

export function Header({
  lang,
  announcementText,
  announcementBackground,
  logo,
  cartCount,
  wishlistCount,
  onOpenSidebar,
  onOpenCart,
  onOpenSearch,
  onNavigate,
}: HeaderProps) {
  const t = UI_COPY[lang];

  return (
    <>
      {announcementText && (
        <div className="announcement-bar" role="region" aria-label="Announcement" style={announcementBackground ? { background: announcementBackground } : undefined}>
          <div className="announcement-track">
            <span>{announcementText} •</span>
            <span>{announcementText} •</span>
            <span>{announcementText} •</span>
            <span>{announcementText} •</span>
          </div>
        </div>
      )}

      <header className="site-header">
        <div className="header-inner">
          <div className="header-left">
            <button
              type="button"
              className="icon-btn"
              onClick={onOpenSidebar}
              aria-label="Open menu"
            >
              <Menu size={20} strokeWidth={1.6} />
            </button>
            <DarkToggle lang={lang} />
          </div>

          <a
            href="#/"
            className="header-logo"
            onClick={(e) => {
              e.preventDefault();
              onNavigate({ view: 'home' });
            }}
            aria-label="Nisa Home"
          >
            <img src={logo} alt="Nisa" />
          </a>

          <div className="header-actions">
            <button
              type="button"
              className="icon-btn"
              onClick={onOpenSearch}
              aria-label="Search"
            >
              <Search size={19} strokeWidth={1.6} />
            </button>
            <a className="icon-btn" href={`/${lang}/account/login`} aria-label="Log in">
              <UserRound size={20} strokeWidth={1.6} />
            </a>
            <button
              type="button"
              className="icon-btn"
              onClick={() => onNavigate({ view: 'wishlist' })}
              aria-label={t.wishlist}
            >
              <Heart size={19} strokeWidth={1.6} />
              {wishlistCount > 0 && <span className="badge-count">{wishlistCount}</span>}
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={onOpenCart}
              aria-label={t.cartTitle}
            >
              <ShoppingBag size={19} strokeWidth={1.6} />
              {cartCount > 0 && <span className="badge-count">{cartCount}</span>}
            </button>
          </div>
        </div>
      </header>
    </>
  );
}
