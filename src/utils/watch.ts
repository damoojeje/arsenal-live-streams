/**
 * Watch-link helpers. Streams open in a NEW TAB so the guide stays put and the
 * viewer can flick back to browse without losing their place.
 */

export function watchHref(gid: string, opts?: { playlist?: string; title?: string }): string {
  if (opts?.playlist) {
    const q = new URLSearchParams({ playlist: opts.playlist });
    if (opts.title) q.set('title', opts.title);
    return `/watch/channel?${q.toString()}`;
  }
  return `/watch/${gid}`;
}

export function openWatch(gid: string, opts?: { playlist?: string; title?: string }): void {
  if (typeof window === 'undefined') return;
  window.open(watchHref(gid, opts), '_blank', 'noopener,noreferrer');
}
