import React from 'react';
import Link from 'next/link';

type Tone = 'cream' | 'ink' | 'inherit';
type Size = 'sm' | 'md' | 'lg';

interface BrandProps {
  size?: Size;
  tone?: Tone;          // wordmark colour context
  href?: string | null; // wrap in a link (default "/")
  tagline?: boolean;    // show "LIVE SPORT" eyebrow
}

const MARK_PX: Record<Size, number> = { sm: 30, md: 38, lg: 52 };
const WORD_PX: Record<Size, string> = { sm: 'text-xl', md: 'text-2xl', lg: 'text-4xl' };

/**
 * Lolli brand lockup — Heritage cannon roundel + Fraunces wordmark.
 * One source of truth for the logo across every screen (coherence rule).
 */
const Brand: React.FC<BrandProps> = ({ size = 'md', tone = 'inherit', href = '/', tagline }) => {
  const px = MARK_PX[size];
  // 'cream'/'ink' force a colour (for fixed-dark surfaces like the player);
  // 'inherit' follows the theme via the semantic ink token.
  const wordColor =
    tone === 'cream' ? 'text-heritage-cream' : tone === 'ink' ? 'text-ink' : 'text-ink';

  const inner = (
    <span className="inline-flex items-center gap-2.5 group">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/assets/brand/lolli-mark.svg"
        alt=""
        width={px}
        height={px}
        className="shrink-0 transition-transform duration-300 group-hover:rotate-[-4deg]"
        style={{ width: px, height: px }}
      />
      <span className="flex flex-col leading-none">
        <span
          className={`font-display font-black tracking-[-0.01em] ${WORD_PX[size]} ${wordColor}`}
          style={{ fontVariationSettings: '"opsz" 144' }}
        >
          Lolli
        </span>
        {tagline && (
          <span className="font-condensed uppercase tracking-[0.32em] text-[10px] mt-1 text-heritage-gold">
            Live Sport
          </span>
        )}
      </span>
    </span>
  );

  if (href === null) return inner;
  return (
    <Link href={href} aria-label="Lolli — home" className="outline-none focus-visible:ring-2 focus-visible:ring-heritage-gold rounded-lg">
      {inner}
    </Link>
  );
};

export default Brand;
