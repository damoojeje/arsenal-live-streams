import { useRef, useCallback } from 'react';

/**
 * Click-and-drag horizontal scrolling for rails (desktop mouse UX) plus the
 * usual native wheel/touch. Returns a ref to attach to the scroll container and
 * handlers. Dragging sets a `data-dragging` flag so child clicks can be ignored
 * during a drag (prevents accidental tile activation when swiping).
 */
export function useDragScroll<T extends HTMLElement = HTMLDivElement>() {
  const ref = useRef<T | null>(null);
  const state = useRef({ down: false, moved: false, startX: 0, startScroll: 0 });

  const onPointerDown = useCallback((e: React.PointerEvent) => {
    // Only primary button / touch / pen; ignore on interactive drags from buttons.
    if (e.button !== 0) return;
    const el = ref.current;
    if (!el) return;
    state.current = { down: true, moved: false, startX: e.clientX, startScroll: el.scrollLeft };
  }, []);

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    const el = ref.current;
    if (!el || !state.current.down) return;
    const dx = e.clientX - state.current.startX;
    if (Math.abs(dx) > 4) {
      if (!state.current.moved) {
        state.current.moved = true;
        el.setAttribute('data-dragging', 'true');
        try { el.setPointerCapture(e.pointerId); } catch {}
      }
      el.scrollLeft = state.current.startScroll - dx;
    }
  }, []);

  const endDrag = useCallback((e: React.PointerEvent) => {
    const el = ref.current;
    state.current.down = false;
    if (el && state.current.moved) {
      // clear the flag next tick so the click that follows the release is swallowed
      setTimeout(() => el.removeAttribute('data-dragging'), 0);
      try { el.releasePointerCapture(e.pointerId); } catch {}
    }
  }, []);

  const onClickCapture = useCallback((e: React.MouseEvent) => {
    // Swallow the click that fires right after a drag so tiles don't activate.
    if (ref.current?.getAttribute('data-dragging')) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, []);

  return {
    ref,
    dragProps: {
      onPointerDown,
      onPointerMove,
      onPointerUp: endDrag,
      onPointerLeave: endDrag,
      onClickCapture,
      style: { cursor: 'grab', touchAction: 'pan-y' as const },
    },
  };
}
