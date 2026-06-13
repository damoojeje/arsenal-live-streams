import { useEffect } from 'react';

/**
 * Set-top "remote control" navigation. Arrow keys move focus between the nearest
 * [data-card] tiles by screen geometry (2D grid feel across rails), and the focused
 * tile is scrolled into view. Enter is handled by the tiles themselves.
 *
 * Pass a ref to the container that holds the tiles.
 */
export function useRemoteNav(containerRef: React.RefObject<HTMLElement>) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      const root = containerRef.current;
      if (!root) return;
      const cards = Array.from(root.querySelectorAll<HTMLElement>('[data-card]'));
      if (cards.length === 0) return;

      const active = document.activeElement as HTMLElement | null;
      // If focus isn't on a card yet, focus the first one.
      if (!active || !active.hasAttribute('data-card')) {
        e.preventDefault();
        cards[0].focus();
        return;
      }

      const a = active.getBoundingClientRect();
      const ax = a.left + a.width / 2;
      const ay = a.top + a.height / 2;
      const horizontal = e.key === 'ArrowLeft' || e.key === 'ArrowRight';
      const dirSign = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;

      let best: HTMLElement | null = null;
      let bestScore = Infinity;
      for (const c of cards) {
        if (c === active) continue;
        const r = c.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const dx = cx - ax;
        const dy = cy - ay;
        if (horizontal) {
          if (Math.sign(dx) !== dirSign || Math.abs(dx) < 4) continue;
          // prefer same row: penalise vertical drift heavily
          const score = Math.abs(dx) + Math.abs(dy) * 3;
          if (score < bestScore) { bestScore = score; best = c; }
        } else {
          if (Math.sign(dy) !== dirSign || Math.abs(dy) < 4) continue;
          const score = Math.abs(dy) + Math.abs(dx) * 2;
          if (score < bestScore) { bestScore = score; best = c; }
        }
      }
      if (best) {
        e.preventDefault();
        best.focus();
        best.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [containerRef]);
}
