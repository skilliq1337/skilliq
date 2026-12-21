import React, { useEffect, useRef, useState } from 'react';

type CursorVariant =
  | 'default'
  | 'pointer'
  | 'text'
  | 'grab'
  | 'grabbing'
  | 'disabled'
  | 'zoom'
  | 'wait'
  | 'move'
  | 'resize-x'
  | 'resize-y';

// Fast, snappy precision tracking (zero sluggish lag)
const DOT_LERP = 0.72;
const RING_LERP = 0.28;

const INTERACTIVE_SELECTOR =
  'a, button, [role="button"], [role="tab"], [role="switch"], [role="checkbox"], [role="radio"], [role="menuitem"], select, summary, label';
const TEXT_SELECTOR =
  'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="button"]):not([type="submit"]), textarea, [contenteditable="true"]';
const DISABLED_SELECTOR =
  ':disabled, [disabled], [aria-disabled="true"], .cursor-not-allowed';

function resolveCursorVariant(target: EventTarget | null, isPressed: boolean): CursorVariant {
  if (!(target instanceof Element)) return 'default';

  // Disabled takes priority so users never get a misleading active pointer
  if (target.closest(DISABLED_SELECTOR)) return 'disabled';

  const textEl = target.closest(TEXT_SELECTOR);
  if (textEl) return 'text';

  // Inspect computed cursor style for full native type coverage
  const computed = window.getComputedStyle(target).cursor;
  if (computed === 'not-allowed' || computed === 'no-drop') return 'disabled';
  if (computed === 'wait' || computed === 'progress') return 'wait';
  if (computed === 'zoom-in' || computed === 'zoom-out') return 'zoom';
  if (computed === 'grabbing') return 'grabbing';
  if (computed === 'grab') return isPressed ? 'grabbing' : 'grab';
  if (computed === 'move' || computed === 'all-scroll' || computed === 'crosshair') return 'move';
  if (computed === 'ew-resize' || computed === 'col-resize' || computed === 'e-resize' || computed === 'w-resize') {
    return 'resize-x';
  }
  if (computed === 'ns-resize' || computed === 'row-resize' || computed === 'n-resize' || computed === 's-resize') {
    return 'resize-y';
  }
  if (computed === 'text' || computed === 'vertical-text') return 'text';
  if (computed === 'pointer') return 'pointer';

  if (target.closest(INTERACTIVE_SELECTOR)) return 'pointer';
  return 'default';
}

function getRingStyle(variant: CursorVariant, pressed: boolean, isDark: boolean) {
  const baseStroke = isDark ? 'rgba(226, 232, 240, 0.65)' : 'rgba(15, 23, 42, 0.42)';
  const accentStroke = isDark ? 'rgba(96, 165, 250, 0.92)' : 'rgba(37, 99, 235, 0.85)';
  const accentFill = isDark ? 'rgba(59, 130, 246, 0.16)' : 'rgba(37, 99, 235, 0.1)';

  let width = 28;
  let height = 28;
  let borderRadius = '9999px';
  let borderStyle = 'solid';
  let borderWidth = '1.5px';
  let borderColor = baseStroke;
  let backgroundColor = 'transparent';
  let scale = pressed ? 0.78 : 1;
  let dotScale = pressed ? 1.45 : 1;
  let dotOpacity = 1;
  let dotBg = isDark ? '#60a5fa' : '#2563eb';
  let showSpin = false;
  let glyph: 'none' | 'slash' | 'cross' | 'grab' | 'zoom' | 'rx' | 'ry' = 'none';

  switch (variant) {
    case 'pointer':
      width = 38;
      height = 38;
      borderColor = accentStroke;
      backgroundColor = accentFill;
      scale = pressed ? 0.78 : 1.06;
      dotScale = pressed ? 1.35 : 0.75;
      break;
    case 'text':
      width = 3;
      height = 22;
      borderRadius = '9999px';
      borderWidth = '0px';
      backgroundColor = isDark ? '#60a5fa' : '#2563eb';
      scale = pressed ? 0.88 : 1;
      dotOpacity = 0;
      break;
    case 'grab':
      width = 34;
      height = 22;
      borderRadius = '9999px';
      borderColor = accentStroke;
      backgroundColor = accentFill;
      glyph = 'grab';
      dotOpacity = 0;
      break;
    case 'grabbing':
      width = 24;
      height = 18;
      borderRadius = '9999px';
      borderColor = accentStroke;
      backgroundColor = isDark ? 'rgba(59, 130, 246, 0.24)' : 'rgba(37, 99, 235, 0.18)';
      scale = 0.94;
      glyph = 'grab';
      dotOpacity = 0;
      break;
    case 'disabled':
      width = 28;
      height = 28;
      borderStyle = 'dashed';
      borderColor = isDark ? 'rgba(248, 113, 113, 0.72)' : 'rgba(220, 38, 38, 0.62)';
      backgroundColor = isDark ? 'rgba(239, 68, 68, 0.08)' : 'rgba(239, 68, 68, 0.06)';
      dotOpacity = 0;
      glyph = 'slash';
      break;
    case 'zoom':
      width = 34;
      height = 34;
      borderColor = accentStroke;
      backgroundColor = accentFill;
      dotOpacity = 0;
      glyph = 'zoom';
      break;
    case 'wait':
      width = 30;
      height = 30;
      borderStyle = 'dashed';
      borderWidth = '2px';
      borderColor = accentStroke;
      dotScale = 0.7;
      showSpin = true;
      break;
    case 'move':
      width = 32;
      height = 32;
      borderColor = accentStroke;
      backgroundColor = accentFill;
      dotOpacity = 0;
      glyph = 'cross';
      break;
    case 'resize-x':
      width = 36;
      height = 20;
      borderRadius = '9999px';
      borderColor = accentStroke;
      backgroundColor = accentFill;
      dotOpacity = 0;
      glyph = 'rx';
      break;
    case 'resize-y':
      width = 20;
      height = 36;
      borderRadius = '9999px';
      borderColor = accentStroke;
      backgroundColor = accentFill;
      dotOpacity = 0;
      glyph = 'ry';
      break;
    default:
      break;
  }

  return {
    width,
    height,
    borderRadius,
    borderStyle,
    borderWidth,
    borderColor,
    backgroundColor,
    scale,
    dotScale,
    dotOpacity,
    dotBg,
    showSpin,
    glyph,
  };
}

export function SlowCustomCursor() {
  const [enabled, setEnabled] = useState(false);
  const layerRef = useRef<HTMLDivElement | null>(null);
  const ringRef = useRef<HTMLDivElement | null>(null);
  const spinnerRef = useRef<HTMLDivElement | null>(null);
  const glyphRef = useRef<HTMLDivElement | null>(null);
  const dotRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const finePointer = window.matchMedia('(pointer: fine)').matches;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!finePointer || reducedMotion) return;
    setEnabled(true);
  }, []);

  useEffect(() => {
    if (!enabled) return;

    const layer = layerRef.current;
    const ring = ringRef.current;
    const spinner = spinnerRef.current;
    const glyphEl = glyphRef.current;
    const dot = dotRef.current;
    if (!layer || !ring || !spinner || !glyphEl || !dot) return;

    let visible = false;
    let pressed = false;
    let variant: CursorVariant = 'default';
    let lastGlyph = 'none';
    let lastDark = document.documentElement.classList.contains('dark');
    let lastTarget: EventTarget | null = null;

    let targetX = window.innerWidth / 2;
    let targetY = window.innerHeight / 2;
    let ringX = targetX;
    let ringY = targetY;
    let dotX = targetX;
    let dotY = targetY;
    let rafId = 0;

    const SVG_NS = 'http://www.w3.org/2000/svg';
    const makeSvg = (w: number, h: number) => {
      const svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('width', String(w));
      svg.setAttribute('height', String(h));
      svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
      svg.setAttribute('fill', 'none');
      return svg;
    };
    const makeEl = (tag: string, attrs: Record<string, string>) => {
      const el = document.createElementNS(SVG_NS, tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
      return el;
    };

    const renderGlyph = (glyph: string, isDark: boolean) => {
      if (glyph === lastGlyph && isDark === lastDark) return;
      lastGlyph = glyph;
      glyphEl.replaceChildren();
      const stroke = isDark ? '#93c5fd' : '#2563eb';
      const errStroke = isDark ? '#f87171' : '#dc2626';
      switch (glyph) {
        case 'slash': {
          const svg = makeSvg(14, 14);
          svg.appendChild(
            makeEl('line', {
              x1: '2.5', y1: '11.5', x2: '11.5', y2: '2.5',
              stroke: errStroke, 'stroke-width': '1.6', 'stroke-linecap': 'round',
            })
          );
          glyphEl.appendChild(svg);
          break;
        }
        case 'cross': {
          const svg = makeSvg(14, 14);
          svg.appendChild(
            makeEl('path', {
              d: 'M7 1.5V12.5M1.5 7H12.5',
              stroke, 'stroke-width': '1.5', 'stroke-linecap': 'round',
            })
          );
          glyphEl.appendChild(svg);
          break;
        }
        case 'grab': {
          const svg = makeSvg(14, 10);
          for (const cy of ['3', '7']) {
            for (const cx of ['4', '7', '10']) {
              svg.appendChild(makeEl('circle', { cx, cy, r: '1', fill: stroke }));
            }
          }
          glyphEl.appendChild(svg);
          break;
        }
        case 'zoom': {
          const svg = makeSvg(14, 14);
          svg.appendChild(
            makeEl('path', {
              d: 'M7 4V10M4 7H10',
              stroke, 'stroke-width': '1.5', 'stroke-linecap': 'round',
            })
          );
          glyphEl.appendChild(svg);
          break;
        }
        case 'rx': {
          const svg = makeSvg(16, 10);
          svg.appendChild(
            makeEl('path', {
              d: 'M4.5 2L1.5 5L4.5 8M11.5 2L14.5 5L11.5 8',
              stroke, 'stroke-width': '1.5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
            })
          );
          glyphEl.appendChild(svg);
          break;
        }
        case 'ry': {
          const svg = makeSvg(10, 16);
          svg.appendChild(
            makeEl('path', {
              d: 'M2 4.5L5 1.5L8 4.5M2 11.5L5 14.5L8 11.5',
              stroke, 'stroke-width': '1.5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
            })
          );
          glyphEl.appendChild(svg);
          break;
        }
        default:
          break;
      }
    };

    const spawnClickRipple = (x: number, y: number, activeVariant: CursorVariant) => {
      if (activeVariant === 'disabled') return;
      const isDark = document.documentElement.classList.contains('dark');
      const color = isDark ? 'rgba(96, 165, 250, 0.75)' : 'rgba(37, 99, 235, 0.65)';
      const glow = isDark ? 'rgba(59, 130, 246, 0.25)' : 'rgba(37, 99, 235, 0.16)';

      const ripple = document.createElement('div');
      ripple.style.position = 'absolute';
      ripple.style.left = '0px';
      ripple.style.top = '0px';
      ripple.style.width = '36px';
      ripple.style.height = '36px';
      ripple.style.borderRadius = '9999px';
      ripple.style.border = `2px solid ${color}`;
      ripple.style.backgroundColor = glow;
      ripple.style.pointerEvents = 'none';
      ripple.style.willChange = 'transform, opacity';
      ripple.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) scale(0.32)`;
      ripple.style.opacity = '0.95';
      layer.appendChild(ripple);

      const anim = ripple.animate(
        [
          {
            transform: `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) scale(0.32)`,
            opacity: 0.92,
          },
          {
            transform: `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) scale(2.15)`,
            opacity: 0,
          },
        ],
        {
          duration: 420,
          easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
          fill: 'forwards',
        }
      );
      anim.onfinish = () => ripple.remove();
      window.setTimeout(() => ripple.remove(), 460);
    };

    const syncVisuals = () => {
      const isDark = document.documentElement.classList.contains('dark');
      const st = getRingStyle(variant, pressed, isDark);

      ring.style.opacity = visible ? '1' : '0';
      ring.style.width = `${st.width}px`;
      ring.style.height = `${st.height}px`;
      ring.style.borderRadius = st.borderRadius;
      ring.style.borderStyle = st.borderStyle;
      ring.style.borderWidth = st.borderWidth;
      ring.style.borderColor = st.borderColor;
      ring.style.backgroundColor = st.backgroundColor;

      spinner.style.opacity = visible && st.showSpin ? '1' : '0';

      dot.style.opacity = visible ? String(st.dotOpacity) : '0';
      dot.style.backgroundColor = st.dotBg;

      renderGlyph(st.glyph, isDark);
      lastDark = isDark;
    };

    let isRunning = false;

    const scheduleFrame = () => {
      if (isRunning) return;
      isRunning = true;
      rafId = window.requestAnimationFrame(animate);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      targetX = e.clientX;
      targetY = e.clientY;
      lastTarget = e.target;
      variant = resolveCursorVariant(e.target, pressed);
      if (!visible) {
        visible = true;
        ringX = targetX;
        ringY = targetY;
        dotX = targetX;
        dotY = targetY;
      }
      syncVisuals();
      scheduleFrame();
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      pressed = true;
      targetX = e.clientX;
      targetY = e.clientY;
      lastTarget = e.target;
      variant = resolveCursorVariant(e.target, true);
      visible = true;
      spawnClickRipple(e.clientX, e.clientY, variant);
      syncVisuals();
      scheduleFrame();
    };

    const onPointerUp = (e: PointerEvent) => {
      pressed = false;
      variant = resolveCursorVariant(e.target ?? lastTarget, false);
      syncVisuals();
      scheduleFrame();
    };

    const onPointerLeave = () => {
      visible = false;
      pressed = false;
      syncVisuals();
    };

    const animate = () => {
      isRunning = false;
      ringX += (targetX - ringX) * RING_LERP;
      ringY += (targetY - ringY) * RING_LERP;
      dotX += (targetX - dotX) * DOT_LERP;
      dotY += (targetY - dotY) * DOT_LERP;

      const ringSettled = Math.abs(targetX - ringX) < 0.15 && Math.abs(targetY - ringY) < 0.15;
      const dotSettled = Math.abs(targetX - dotX) < 0.15 && Math.abs(targetY - dotY) < 0.15;
      if (ringSettled) {
        ringX = targetX;
        ringY = targetY;
      }
      if (dotSettled) {
        dotX = targetX;
        dotY = targetY;
      }

      const isDark = document.documentElement.classList.contains('dark');
      const st = getRingStyle(variant, pressed, isDark);

      ring.style.transform = `translate3d(${ringX}px, ${ringY}px, 0) translate(-50%, -50%) scale(${st.scale})`;
      dot.style.transform = `translate3d(${dotX}px, ${dotY}px, 0) translate(-50%, -50%) scale(${st.dotScale})`;

      if (!ringSettled || !dotSettled) {
        scheduleFrame();
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    document.addEventListener('pointerleave', onPointerLeave);
    window.addEventListener('blur', onPointerLeave);

    return () => {
      window.cancelAnimationFrame(rafId);
      isRunning = false;
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      document.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('blur', onPointerLeave);
    };
  }, [enabled]);

  if (!enabled) return null;

  return (
    <div
      ref={layerRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[9999] overflow-hidden"
    >
      <div
        ref={ringRef}
        className="absolute top-0 left-0 flex items-center justify-center will-change-transform transition-[width,height,border-radius,border-color,background-color,opacity] duration-150 ease-out opacity-0"
      >
        <div
          ref={spinnerRef}
          className="absolute inset-[-2px] rounded-full border-2 border-transparent border-t-blue-500 animate-spin opacity-0 transition-opacity duration-150"
        />
        <div
          ref={glyphRef}
          className="flex items-center justify-center pointer-events-none"
        />
      </div>
      <div
        ref={dotRef}
        className="absolute top-0 left-0 w-2 h-2 rounded-full will-change-transform transition-opacity duration-100 opacity-0 shadow-xs"
      />
    </div>
  );
}
