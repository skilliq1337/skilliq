import { describe, expect, it } from 'vitest';
import { getScreenTier, resolveViewportState } from '../src/hooks/useViewport.ts';

describe('Smart Screen Size & Viewport Detection', () => {
  it('classifies extra-small and small mobile screens accurately', () => {
    expect(getScreenTier(320)).toBe('xs');
    expect(getScreenTier(479)).toBe('xs');
    expect(getScreenTier(480)).toBe('sm');
    expect(getScreenTier(640)).toBe('md');

    const phone = resolveViewportState(360, 740, true);
    expect(phone.tier).toBe('xs');
    expect(phone.isExtraSmall).toBe(true);
    expect(phone.isMobile).toBe(true);
    expect(phone.isTablet).toBe(false);
    expect(phone.isDesktop).toBe(false);
    expect(phone.isTouch).toBe(true);
  });

  it('classifies tablet, compact desktop, and wide desktop screens accurately', () => {
    const tablet = resolveViewportState(768, 1024, true);
    expect(tablet.tier).toBe('lg');
    expect(tablet.isMobile).toBe(false);
    expect(tablet.isTablet).toBe(true);
    expect(tablet.isDesktop).toBe(false);

    const compactLaptop = resolveViewportState(1100, 620, false);
    expect(compactLaptop.tier).toBe('xl');
    expect(compactLaptop.isDesktop).toBe(true);
    expect(compactLaptop.isCompactDesktop).toBe(true);
    expect(compactLaptop.isCompactHeight).toBe(true);

    const desktop = resolveViewportState(1440, 900, false);
    expect(desktop.tier).toBe('2xl');
    expect(desktop.isDesktop).toBe(true);
    expect(desktop.isCompactDesktop).toBe(false);
    expect(desktop.isCompactHeight).toBe(false);
  });
});
