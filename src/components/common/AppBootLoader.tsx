import React, { useEffect, useId, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  BookOpen,
  CheckCircle2,
  Globe,
  GraduationCap,
  Minus,
  Square,
  Wifi,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import {
  closeDesktopWindow,
  isElectronEnvironment,
  minimizeDesktopWindow,
  toggleMaximizeDesktopWindow,
} from '../../lib/desktopBridge.ts';
import {
  installReloadAudioUnlock,
  isReloadSoundEnabled,
  playReloadCompleteSound,
  playReloadStageSound,
  playReloadStartSound,
} from '../../lib/reloadSoundEffects.ts';
import { useTheme } from '../../contexts/ThemeContext.tsx';
import { BrandLogo } from './BrandLogo.tsx';

const DESKTOP_RELOAD_EVENT = 'skilliq:trigger-desktop-reload';
export const RELOAD_COMPLETED_AT_KEY = 'skilliq_reload_completed_at';
export const MIN_RELOAD_DISPLAY_MS = 2400;

export function triggerDesktopReload(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(DESKTOP_RELOAD_EVENT));
}

export function wasRecentlyReloaded(withinMs = 6000): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.sessionStorage.getItem(RELOAD_COMPLETED_AT_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    window.sessionStorage.removeItem(RELOAD_COMPLETED_AT_KEY);
    return Number.isFinite(ts) && Date.now() - ts < withinMs;
  } catch {
    return false;
  }
}

interface AppBootLoaderProps {
  mode?: 'boot' | 'reload';
  stageIndex?: number;
  progress?: number;
}

const ORBIT_STATIONS = [
  {
    key: 'globe',
    Icon: Globe,
    x: '-translate-x-28 -translate-y-8 sm:-translate-x-40 sm:-translate-y-10',
  },
  {
    key: 'wifi',
    Icon: Wifi,
    x: 'translate-x-28 -translate-y-8 sm:translate-x-40 sm:-translate-y-10',
  },
  {
    key: 'book',
    Icon: BookOpen,
    x: '-translate-x-24 translate-y-12 sm:-translate-x-36 sm:translate-y-14',
  },
  {
    key: 'cap',
    Icon: GraduationCap,
    x: 'translate-x-24 translate-y-12 sm:translate-x-36 sm:translate-y-14',
  },
] as const;

/**
 * Silky Apple-style cursive signature reveal ("Internet For EveryOne"):
 * Synchronized left-to-right clip sweep + fine luminous nib outline + calligraphic flourish.
 */
function AppleSignatureMark({
  reducedMotion,
  isDark,
}: {
  reducedMotion: boolean | null;
  isDark: boolean;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const clipId = `sig-clip-${uid}`;
  const inkGradId = `sig-ink-${uid}`;
  const strokeGradId = `sig-stroke-${uid}`;
  const inkStart = isDark ? '#F8FAFC' : '#0F172A';
  const inkAccent = isDark ? '#60A5FA' : '#2563EB';
  const signatureFontFamily = "'Great Vibes', 'Brush Script MT', 'Segoe Script', cursive";

  return (
    <div className="relative w-full max-w-[660px] mx-auto px-2">
      <svg
        viewBox="0 0 760 156"
        className="w-full h-auto overflow-visible"
        role="img"
        aria-label="Internet For EveryOne"
      >
        <defs>
          <linearGradient id={inkGradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={inkStart} />
            <stop offset="56%" stopColor={inkStart} />
            <stop offset="100%" stopColor={inkAccent} />
          </linearGradient>

          <linearGradient id={strokeGradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#2563EB" />
            <stop offset="50%" stopColor="#0EA5E9" />
            <stop offset="100%" stopColor="#2563EB" />
          </linearGradient>

          <clipPath id={clipId}>
            {reducedMotion ? (
              <rect x="0" y="0" width="760" height="156" />
            ) : (
              <motion.rect
                x="0"
                y="0"
                width="760"
                height="156"
                style={{ transformOrigin: '0px 78px' }}
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{
                  duration: 1.55,
                  delay: 0.16,
                  ease: [0.19, 1, 0.22, 1],
                }}
              />
            )}
          </clipPath>
        </defs>

        {/* Fine Apple-Pencil guide stroke synced with the calligraphic ink sweep */}
        <g clipPath={`url(#${clipId})`}>
          <motion.text
            x="380"
            y="94"
            textAnchor="middle"
            fill="none"
            stroke={`url(#${strokeGradId})`}
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{
              fontFamily: signatureFontFamily,
              fontSize: '76px',
              letterSpacing: '0.015em',
            }}
            initial={reducedMotion ? { opacity: 0.25 } : { opacity: 0.8 }}
            animate={{ opacity: 0.2 }}
            transition={{ duration: 1.75, ease: [0.22, 1, 0.36, 1] }}
          >
            Internet For EveryOne
          </motion.text>

          <text
            x="380"
            y="94"
            textAnchor="middle"
            fill={`url(#${inkGradId})`}
            style={{
              fontFamily: signatureFontFamily,
              fontSize: '76px',
              letterSpacing: '0.015em',
            }}
          >
            Internet For EveryOne
          </text>
        </g>

        {/* Fluid calligraphic underline flick */}
        <motion.path
          d="M 142 124 C 248 106, 472 138, 618 112"
          fill="none"
          stroke={`url(#${strokeGradId})`}
          strokeWidth="2.8"
          strokeLinecap="round"
          initial={reducedMotion ? { pathLength: 1, opacity: 0.9 } : { pathLength: 0, opacity: 0 }}
          animate={{ pathLength: 1, opacity: 0.9 }}
          transition={
            reducedMotion
              ? undefined
              : {
                  pathLength: { duration: 0.85, delay: 0.9, ease: [0.19, 1, 0.22, 1] },
                  opacity: { duration: 0.25, delay: 0.9 },
                }
          }
        />
      </svg>
    </div>
  );
}

/**
 * Smooth 60fps progress curve over MIN_RELOAD_DISPLAY_MS using requestAnimationFrame
 * so the bar and percentage glide seamlessly from 0% to 100% without stepped jumps.
 */
function useSmoothReloadProgress(active: boolean, durationMs: number): number {
  const [progress, setProgress] = useState(4);

  useEffect(() => {
    if (!active) return;
    let rafId = 0;
    const start = performance.now();

    const tick = (now: number) => {
      const elapsed = now - start;
      const t = Math.min(1, Math.max(0, elapsed / durationMs));
      // Smooth quintic ease-in-out glide
      const eased =
        t < 0.5 ? 16 * t * t * t * t * t : 1 - Math.pow(-2 * t + 2, 5) / 2;
      const pct = Math.min(100, Math.max(4, Math.round(4 + eased * 96)));
      setProgress(pct);
      if (t < 1) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [active, durationMs]);

  return progress;
}

export function AppBootLoader({
  mode = 'boot',
  stageIndex,
  progress,
}: AppBootLoaderProps) {
  const { t } = useI18n();
  const { resolvedTheme } = useTheme();
  const prefersReducedMotion = useReducedMotion();
  const inElectron = isElectronEnvironment();
  const [autoStage, setAutoStage] = useState(0);
  const progressDurationMs = Math.max(400, MIN_RELOAD_DISPLAY_MS - 260);
  const smoothProgress = useSmoothReloadProgress(typeof progress !== 'number', progressDurationMs);

  const activeStage = typeof stageIndex === 'number' ? stageIndex : autoStage;
  const activeProgress =
    typeof progress === 'number'
      ? Math.max(0, Math.min(100, Math.round(progress)))
      : smoothProgress;

  useEffect(() => {
    const uninstall = installReloadAudioUnlock();
    if (mode === 'boot') {
      if (isReloadSoundEnabled()) {
        void playReloadStartSound();
      }
      const s1 = window.setTimeout(() => {
        setAutoStage(1);
        if (isReloadSoundEnabled()) void playReloadStageSound(1);
      }, 780);
      const s2 = window.setTimeout(() => {
        setAutoStage(2);
        if (isReloadSoundEnabled()) void playReloadCompleteSound();
      }, 1680);
      return () => {
        uninstall();
        window.clearTimeout(s1);
        window.clearTimeout(s2);
      };
    }
    return uninstall;
  }, [mode]);

  const stageLabel =
    activeStage >= 2
      ? t.desktop.reloadStageReady
      : activeStage === 1
        ? t.desktop.reloadStageSync
        : t.desktop.reloadStageConnect;

  return (
    <motion.div
      role="status"
      aria-live="polite"
      aria-label={t.common.loading}
      initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, filter: 'blur(6px)' }}
      transition={{ duration: 0.45, ease: [0.19, 1, 0.22, 1] }}
      className="fixed inset-0 z-[120] min-h-[100dvh] w-full overflow-hidden bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex flex-col justify-between select-none"
    >
      {/* Apple-style Soft Luminous Field */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_72%_58%_at_50%_46%,rgba(37,99,235,0.11),transparent_70%)] dark:bg-[radial-gradient(ellipse_72%_58%_at_50%_46%,rgba(59,130,246,0.22),transparent_70%)]"
      />

      {/* Frameless Window Drag + Window Controls (Electron only) */}
      <div
        className={`relative z-20 h-14 px-4 sm:px-6 flex items-center justify-end gap-4 ${
          inElectron ? 'desktop-drag-region' : ''
        }`}
      >
        {inElectron && (
          <div className="hidden sm:flex items-center gap-0.5 desktop-no-drag">
            <button
              type="button"
              onClick={() => void minimizeDesktopWindow()}
              aria-label="Minimize window"
              className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void toggleMaximizeDesktopWindow()}
              aria-label="Maximize window"
              className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
            >
              <Square className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => void closeDesktopWindow()}
              aria-label="Close window"
              className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-red-600 hover:text-white transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Centerpiece: Orbital Emblem + Icons + Apple-Style Handwriting Signature */}
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-5 sm:px-8 py-6">
        <div className="relative flex items-center justify-center w-64 h-40 sm:w-80 sm:h-44">
          <motion.div
            aria-hidden="true"
            animate={prefersReducedMotion ? undefined : { rotate: 360 }}
            transition={
              prefersReducedMotion
                ? undefined
                : { duration: 28, repeat: Infinity, ease: 'linear' }
            }
            className="absolute w-32 h-32 sm:w-40 sm:h-40 rounded-full border border-dashed border-blue-500/25 dark:border-blue-400/25"
          />
          <motion.div
            aria-hidden="true"
            animate={prefersReducedMotion ? undefined : { rotate: -360 }}
            transition={
              prefersReducedMotion
                ? undefined
                : { duration: 40, repeat: Infinity, ease: 'linear' }
            }
            className="absolute w-44 h-44 sm:w-52 sm:h-52 rounded-full border border-slate-300/60 dark:border-slate-700/50"
          />

          {ORBIT_STATIONS.map(({ key, Icon, x }, idx) => {
            const isActiveStation = idx <= activeStage + 1;
            return (
              <motion.div
                key={key}
                aria-hidden="true"
                initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.8 }}
                animate={
                  prefersReducedMotion
                    ? { opacity: isActiveStation ? 1 : 0.45 }
                    : {
                        opacity: isActiveStation ? 1 : 0.45,
                        scale: isActiveStation ? 1 : 0.92,
                        y: [0, idx % 2 === 0 ? -4 : 4, 0],
                      }
                }
                transition={{
                  opacity: { duration: 0.45, delay: idx * 0.08, ease: [0.19, 1, 0.22, 1] },
                  scale: { duration: 0.45, delay: idx * 0.08, ease: [0.19, 1, 0.22, 1] },
                  y: {
                    duration: 3.6 + idx * 0.4,
                    repeat: Infinity,
                    ease: 'easeInOut',
                  },
                }}
                className={`absolute ${x} w-10 h-10 sm:w-11 sm:h-11 rounded-2xl border border-slate-200/90 dark:border-slate-700/80 bg-white/95 dark:bg-slate-900/95 shadow-sm flex items-center justify-center`}
              >
                <Icon
                  className={`w-4 h-4 sm:w-5 sm:h-5 transition-colors duration-300 ${
                    isActiveStation
                      ? 'text-blue-600 dark:text-blue-400'
                      : 'text-slate-400 dark:text-slate-500'
                  }`}
                />
              </motion.div>
            );
          })}

          <motion.div
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.55, ease: [0.19, 1, 0.22, 1] }}
            className="relative px-4 py-3 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 shadow-lg overflow-hidden"
          >
            <BrandLogo className="h-9 sm:h-11 w-auto relative z-10" />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 -left-1/3 w-1/2 bg-gradient-to-r from-transparent via-white/75 dark:via-blue-300/25 to-transparent animate-boot-sheen z-20"
            />
          </motion.div>
        </div>

        {/* Apple-Style Calligraphic Signature: "Internet For EveryOne" */}
        <motion.div
          initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.06, ease: [0.19, 1, 0.22, 1] }}
          className="mt-2 w-full flex flex-col items-center text-center"
        >
          <AppleSignatureMark reducedMotion={prefersReducedMotion} isDark={resolvedTheme === 'dark'} />

          {/* Smoothly Crossfading Stage Status + Tabular Percentage */}
          <div className="mt-1 h-6 flex items-center justify-center gap-2 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
            <AnimatePresence mode="wait">
              <motion.span
                key={activeStage}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.25, ease: [0.19, 1, 0.22, 1] }}
                className="inline-flex items-center gap-2"
              >
                {activeStage >= 2 ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                ) : (
                  <Globe className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                )}
                <span>{stageLabel}</span>
              </motion.span>
            </AnimatePresence>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200 font-semibold w-10 text-start">
              {activeProgress}%
            </span>
          </div>
        </motion.div>

        {/* Continuous 60fps Compositor Progress Track */}
        <div
          aria-hidden="true"
          className="mt-5 w-64 sm:w-72 h-1.5 rounded-full bg-slate-200/90 dark:bg-slate-800 overflow-hidden"
        >
          <div
            className="h-full w-full origin-left rounded-full bg-gradient-to-r from-blue-600 via-sky-500 to-blue-600 dark:from-blue-500 dark:via-sky-400 dark:to-blue-500 will-change-transform"
            style={{ transform: `scaleX(${activeProgress / 100})` }}
          />
        </div>

        <span className="sr-only">{t.common.loading}</span>
      </div>

      <div aria-hidden="true" className="h-14 shrink-0" />
    </motion.div>
  );
}

export function DesktopReloadOverlay() {
  const [reloading, setReloading] = useState(false);
  const [stageIndex, setStageIndex] = useState(0);
  const smoothProgress = useSmoothReloadProgress(reloading, Math.max(400, MIN_RELOAD_DISPLAY_MS - 260));

  useEffect(() => {
    const onTriggerReload = () => {
      setReloading((alreadyReloading) => {
        if (alreadyReloading) return true;
        setStageIndex(0);
        void playReloadStartSound();
        return true;
      });
    };

    window.addEventListener(DESKTOP_RELOAD_EVENT, onTriggerReload);
    return () => window.removeEventListener(DESKTOP_RELOAD_EVENT, onTriggerReload);
  }, []);

  useEffect(() => {
    if (!reloading) return;

    const t1 = window.setTimeout(() => {
      setStageIndex(1);
      void playReloadStageSound(1);
    }, 780);

    const t2 = window.setTimeout(() => {
      setStageIndex(2);
      void playReloadCompleteSound();
    }, 1680);

    const t3 = window.setTimeout(() => {
      try {
        window.sessionStorage.setItem(RELOAD_COMPLETED_AT_KEY, String(Date.now()));
      } catch {
        // ignore storage restrictions
      }
      window.location.reload();
    }, MIN_RELOAD_DISPLAY_MS);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [reloading]);

  return (
    <AnimatePresence>
      {reloading && (
        <AppBootLoader mode="reload" stageIndex={stageIndex} progress={smoothProgress} />
      )}
    </AnimatePresence>
  );
}
