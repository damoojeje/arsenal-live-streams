import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import Brand from '../brand/Brand';
import ThemeToggle from './ThemeToggle';
import { fetchMatches } from '../../services/resolver';

interface TopNavProps {
  liveCount?: number; // pass to skip the internal fetch
}

const LINKS = [
  { href: '/guide', label: 'Guide' },
  { href: '/category/channels/all', label: 'Channels' },
  { href: '/status', label: 'Status' },
];

/**
 * Persistent Highbury-Heritage top navigation. One nav for every page
 * (coherence rule) — brand lockup, section links with active state, a live
 * pill, a theme toggle, and a gold deco rule. Colours follow the theme tokens.
 */
const TopNav: React.FC<TopNavProps> = ({ liveCount }) => {
  const router = useRouter();
  const [live, setLive] = useState<number | null>(liveCount ?? null);

  useEffect(() => {
    if (liveCount !== undefined) { setLive(liveCount); return; }
    let on = true;
    fetchMatches(true).then((m) => on && setLive(m.total_live)).catch(() => {});
    return () => { on = false; };
  }, [liveCount]);

  const isActive = (href: string) =>
    router.pathname === href || (href !== '/' && router.pathname.startsWith(href));

  return (
    <header className="sticky top-0 z-50 backdrop-blur-xl border-b border-line/40 bg-bar/90 text-ink">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="flex items-center justify-between h-16">
          <Brand size="md" />

          <nav className="flex items-center gap-1 sm:gap-2" aria-label="Primary">
            {LINKS.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                aria-current={isActive(l.href) ? 'page' : undefined}
                className={`relative font-condensed uppercase tracking-[0.14em] text-[13px] px-2.5 sm:px-3 py-2 transition-colors ${
                  isActive(l.href) ? 'text-heritage-red' : 'text-muted hover:text-ink'
                }`}
              >
                {l.label}
                {isActive(l.href) && (
                  <span className="absolute left-2.5 right-2.5 -bottom-px h-0.5 bg-heritage-gold" />
                )}
              </Link>
            ))}

            {live !== null && live > 0 && (
              <Link
                href="/guide?live=1"
                className="ml-1 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-heritage-red text-heritage-cream"
                aria-label={`${live} live now`}
              >
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full rounded-full bg-heritage-cream/70 opacity-75 animate-ping" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-heritage-cream" />
                </span>
                <span className="font-condensed font-semibold text-[12px] tabular-nums">{live}</span>
                <span className="font-condensed uppercase tracking-wider text-[10px] hidden sm:inline">live</span>
              </Link>
            )}

            <ThemeToggle />
          </nav>
        </div>
      </div>
      <div className="h-px bg-gradient-to-r from-transparent via-heritage-gold/50 to-transparent" />
    </header>
  );
};

export default TopNav;
