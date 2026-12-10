import { useEffect, useState } from 'react';

export type ScreenTier = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';

export interface ViewportState {
  width: number;
  height: number;
  tier: ScreenTier;
  isExtraSmall: boolean;
  isMobile: boolean;
  isTablet: boolean;
  isCompactDesktop: boolean;
  isDesktop: boolean;
  isCompactHeight: boolean;
  isLandscape: boolean;
  isTouch: boolean;
}

export function getScreenTier(width: number): ScreenTier {
  if (width < 480) return 'xs';
  if (width < 640) return 'sm';
  if (width < 768) return 'md';
  if (width < 1024) return 'lg';
  if (width < 1280) return 'xl';
  return '2xl';
}

export function resolveViewportState(
  width: number,
  height: number,
  isTouch = false
): ViewportState {
  const safeW = Math.max(240, Math.round(Number.isFinite(width) ? width : 1280));
  const safeH = Math.max(240, Math.round(Number.isFinite(height) ? height : 800));
  const tier = getScreenTier(safeW);

  return {
    width: safeW,
    height: safeH,
    tier,
    isExtraSmall: safeW < 480,
    isMobile: safeW < 768,
    isTablet: safeW >= 768 && safeW < 1024,
    isCompactDesktop: safeW >= 1024 && safeW < 1200,
    isDesktop: safeW >= 1024,
    isCompactHeight: safeH < 640,
    isLandscape: safeW > safeH,
    isTouch,
  };
}

function readCurrentViewport(): ViewportState {
  if (typeof window === 'undefined') {
    return resolveViewportState(1280, 800, false);
  }
  const vv = window.visualViewport;
  const width = vv ? Math.round(vv.width) : window.innerWidth;
  const height = vv ? Math.round(vv.height) : window.innerHeight;
  const coarsePointer =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)').matches
      : false;
  return resolveViewportState(width, height, coarsePointer);
}

export function applyViewportRootAttributes(state: ViewportState): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.screenTier = state.tier;
  root.dataset.mobile = state.isMobile ? 'true' : 'false';
  root.dataset.touch = state.isTouch ? 'true' : 'false';
  root.dataset.compactHeight = state.isCompactHeight ? 'true' : 'false';
  root.style.setProperty('--app-vw', `${state.width}px`);
  root.style.setProperty('--app-vh', `${state.height}px`);
}

export function useViewport(): ViewportState {
  const [viewport, setViewport] = useState<ViewportState>(() => readCurrentViewport());

  useEffect(() => {
    if (typeof window === 'undefined') return;

    let rafId = 0;
    const sync = () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        const next = readCurrentViewport();
        applyViewportRootAttributes(next);
        setViewport((prev) => {
          if (
            prev.width === next.width &&
            prev.height === next.height &&
            prev.tier === next.tier &&
            prev.isTouch === next.isTouch
          ) {
            return prev;
          }
          return next;
        });
      });
    };

    sync();

    window.addEventListener('resize', sync, { passive: true });
    window.addEventListener('orientationchange', sync, { passive: true });
    window.visualViewport?.addEventListener('resize', sync, { passive: true });

    const mediaQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(pointer: coarse)')
        : null;
    mediaQuery?.addEventListener?.('change', sync);

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && document.documentElement) {
      resizeObserver = new ResizeObserver(sync);
      resizeObserver.observe(document.documentElement);
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', sync);
      window.removeEventListener('orientationchange', sync);
      window.visualViewport?.removeEventListener('resize', sync);
      mediaQuery?.removeEventListener?.('change', sync);
      resizeObserver?.disconnect();
    };
  }, []);

  return viewport;
}
