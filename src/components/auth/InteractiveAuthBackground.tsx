import React, { useEffect, useRef } from 'react';
import { useTheme } from '../../contexts/ThemeContext.tsx';

interface ColorOrb {
  x: number;
  y: number;
  vx: number;
  vy: number;
  baseRadius: number;
  hue: number;
  saturation: number;
  lightnessLight: number;
  lightnessDark: number;
  hueDrift: number;
  phase: number;
  mass: number;
}

interface SparkNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hue: number;
  alpha: number;
}

export function InteractiveAuthBackground() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { resolvedTheme } = useTheme();
  const isDarkRef = useRef(resolvedTheme === 'dark');

  useEffect(() => {
    isDarkRef.current = resolvedTheme === 'dark';
  }, [resolvedTheme]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    // Fresh random harmonious vibrant palette on every page entry
    const baseHue = Math.random() * 360;
    const goldenAngle = 137.508;
    const orbCount = 12;
    const orbs: ColorOrb[] = Array.from({ length: orbCount }, (_, i) => {
      const hue = (baseHue + i * goldenAngle + (Math.random() - 0.5) * 38 + 360) % 360;
      const minDim = Math.min(width, height);
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.65,
        vy: (Math.random() - 0.5) * 0.65,
        baseRadius: minDim * (0.18 + Math.random() * 0.16),
        hue,
        saturation: 78 + Math.random() * 18,
        lightnessLight: 60 + Math.random() * 14,
        lightnessDark: 48 + Math.random() * 16,
        hueDrift: (Math.random() - 0.5) * 0.08,
        phase: Math.random() * Math.PI * 2,
        mass: 0.7 + Math.random() * 0.7,
      };
    });

    const nodeCount = 26;
    const nodes: SparkNode[] = Array.from({ length: nodeCount }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.7,
      vy: (Math.random() - 0.5) * 0.7,
      radius: 2.2 + Math.random() * 3.5,
      hue: (baseHue + i * 29 + Math.random() * 25) % 360,
      alpha: 0.35 + Math.random() * 0.4,
    }));

    const pointer = {
      x: width * 0.5,
      y: height * 0.5,
      targetX: width * 0.5,
      targetY: height * 0.5,
      vx: 0,
      vy: 0,
      active: false,
      lastX: width * 0.5,
      lastY: height * 0.5,
    };

    const handlePointerMove = (e: PointerEvent) => {
      pointer.active = true;
      pointer.targetX = e.clientX;
      pointer.targetY = e.clientY;
    };

    const handlePointerLeave = () => {
      pointer.active = false;
    };

    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerleave', handlePointerLeave);

    let rafId = 0;
    let tick = 0;

    const renderFrame = () => {
      tick += 0.016;
      const isDark = isDarkRef.current;

      // Slow, silky pointer tracking + velocity calculation
      pointer.x += (pointer.targetX - pointer.x) * 0.04;
      pointer.y += (pointer.targetY - pointer.y) * 0.04;
      pointer.vx = (pointer.x - pointer.lastX) * 0.45;
      pointer.vy = (pointer.y - pointer.lastY) * 0.45;
      pointer.lastX = pointer.x;
      pointer.lastY = pointer.y;

      // Clean base fill
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = isDark ? '#070c1a' : '#f4f7ff';
      ctx.fillRect(0, 0, width, height);

      // Blend vibrant glowing color orbs
      ctx.globalCompositeOperation = isDark ? 'screen' : 'multiply';

      for (let i = 0; i < orbs.length; i++) {
        const orb = orbs[i];
        orb.hue = (orb.hue + orb.hueDrift + 360) % 360;

        // Organic floating acceleration
        orb.vx += Math.cos(tick * 0.7 + orb.phase) * 0.014;
        orb.vy += Math.sin(tick * 0.6 + orb.phase * 1.3) * 0.014;

        // Cursor-driven fluid displacement & swirl
        if (pointer.active) {
          const dx = orb.x - pointer.x;
          const dy = orb.y - pointer.y;
          const distSq = dx * dx + dy * dy;
          const influenceRadius = Math.max(260, Math.min(width, height) * 0.42);
          if (distSq < influenceRadius * influenceRadius && distSq > 1) {
            const dist = Math.sqrt(distSq);
            const force = (1 - dist / influenceRadius) / orb.mass;
            // Push gently away + carry cursor momentum + slight swirl
            const nx = dx / dist;
            const ny = dy / dist;
            orb.vx += nx * force * 0.72 - ny * force * 0.35 + pointer.vx * force * 0.09;
            orb.vy += ny * force * 0.72 + nx * force * 0.35 + pointer.vy * force * 0.09;
          }
        }

        // Velocity damping & speed limit
        orb.vx *= 0.965;
        orb.vy *= 0.965;
        orb.x += orb.vx;
        orb.y += orb.vy;

        // Soft wrap/bounce inside viewport padding
        const pad = orb.baseRadius * 0.35;
        if (orb.x < -pad) {
          orb.x = -pad;
          orb.vx = Math.abs(orb.vx) * 0.8 + 0.15;
        } else if (orb.x > width + pad) {
          orb.x = width + pad;
          orb.vx = -Math.abs(orb.vx) * 0.8 - 0.15;
        }
        if (orb.y < -pad) {
          orb.y = -pad;
          orb.vy = Math.abs(orb.vy) * 0.8 + 0.15;
        } else if (orb.y > height + pad) {
          orb.y = height + pad;
          orb.vy = -Math.abs(orb.vy) * 0.8 - 0.15;
        }

        const pulseRadius = orb.baseRadius * (1 + Math.sin(tick * 1.1 + orb.phase) * 0.06);
        const l = isDark ? orb.lightnessDark : orb.lightnessLight;
        const alphaCenter = isDark ? 0.38 : 0.24;
        const alphaMid = isDark ? 0.14 : 0.09;

        const grad = ctx.createRadialGradient(orb.x, orb.y, 0, orb.x, orb.y, pulseRadius);
        grad.addColorStop(0, `hsla(${orb.hue}, ${orb.saturation}%, ${l}%, ${alphaCenter})`);
        grad.addColorStop(0.55, `hsla(${(orb.hue + 18) % 360}, ${orb.saturation}%, ${l}%, ${alphaMid})`);
        grad.addColorStop(1, `hsla(${orb.hue}, ${orb.saturation}%, ${l}%, 0)`);

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(orb.x, orb.y, pulseRadius, 0, Math.PI * 2);
        ctx.fill();
      }

      // Interactive luminous cursor halo that follows pointer
      if (pointer.active) {
        const cursorHue = (baseHue + tick * 28) % 360;
        const haloRadius = Math.min(width, height) * 0.24;
        const halo = ctx.createRadialGradient(
          pointer.x,
          pointer.y,
          0,
          pointer.x,
          pointer.y,
          haloRadius
        );
        halo.addColorStop(
          0,
          isDark
            ? `hsla(${cursorHue}, 92%, 62%, 0.28)`
            : `hsla(${cursorHue}, 85%, 64%, 0.18)`
        );
        halo.addColorStop(
          0.5,
          isDark
            ? `hsla(${(cursorHue + 45) % 360}, 90%, 56%, 0.09)`
            : `hsla(${(cursorHue + 45) % 360}, 82%, 62%, 0.06)`
        );
        halo.addColorStop(1, 'hsla(0, 0%, 0%, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(pointer.x, pointer.y, haloRadius, 0, Math.PI * 2);
        ctx.fill();
      }

      // Floating colorful particles + cursor tether lines
      ctx.globalCompositeOperation = 'source-over';
      for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i];
        node.hue = (node.hue + 0.15) % 360;

        if (pointer.active) {
          const dx = pointer.x - node.x;
          const dy = pointer.y - node.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 220 && dist > 1) {
            // Gently attract into an orbiting swirl around the cursor
            const pull = (1 - dist / 220) * 0.16;
            const nx = dx / dist;
            const ny = dy / dist;
            node.vx += (dist > 64 ? nx : -nx) * pull - ny * pull * 0.8 + pointer.vx * 0.015;
            node.vy += (dist > 64 ? ny : -ny) * pull + nx * pull * 0.8 + pointer.vy * 0.015;

            ctx.strokeStyle = isDark
              ? `hsla(${node.hue}, 88%, 68%, ${(1 - dist / 220) * 0.26})`
              : `hsla(${node.hue}, 82%, 52%, ${(1 - dist / 220) * 0.22})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(node.x, node.y);
            ctx.lineTo(pointer.x, pointer.y);
            ctx.stroke();
          }
        }

        node.vx *= 0.985;
        node.vy *= 0.985;
        node.x += node.vx;
        node.y += node.vy;

        if (node.x < 0) node.x = width;
        if (node.x > width) node.x = 0;
        if (node.y < 0) node.y = height;
        if (node.y > height) node.y = 0;

        ctx.fillStyle = isDark
          ? `hsla(${node.hue}, 90%, 70%, ${node.alpha})`
          : `hsla(${node.hue}, 85%, 54%, ${node.alpha * 0.75})`;
        ctx.beginPath();
        ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
        ctx.fill();
      }

      if (!prefersReducedMotion) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    renderFrame();

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerleave', handlePointerLeave);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 overflow-hidden pointer-events-none select-none"
    >
      <canvas ref={canvasRef} className="block w-full h-full" />
      <div className="absolute inset-0 backdrop-blur-[42px] bg-white/15 dark:bg-slate-950/20" />
    </div>
  );
}
