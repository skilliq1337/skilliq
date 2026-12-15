import React, { useCallback, useEffect, useId, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Compass,
  Download,
  FileText,
  Flame,
  Globe,
  GraduationCap,
  HeartHandshake,
  Layers,
  Maximize2,
  MessageSquare,
  Minus,
  PlayCircle,
  Search,
  ShieldCheck,
  Sparkles,
  Square,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import {
  closeDesktopWindow,
  getDesktopWelcomeStatus,
  isElectronEnvironment,
  markDesktopWelcomeSeen,
  minimizeDesktopWindow,
  toggleMaximizeDesktopWindow,
} from '../../lib/desktopBridge.ts';
import { BrandLogo } from '../common/BrandLogo.tsx';
import { MIN_RELOAD_DISPLAY_MS } from '../common/AppBootLoader.tsx';

const DESKTOP_WELCOME_PREVIEW_EVENT = 'skilliq:preview-desktop-welcome';

export function triggerDesktopWelcomePreview(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(DESKTOP_WELCOME_PREVIEW_EVENT));
}

/**
 * Automatically detects the user's operating system color scheme (Dark or Light)
 * and subscribes to live OS theme changes while the Welcome Page is open.
 */
function useOsColorScheme(): 'dark' | 'light' {
  const [scheme, setScheme] = useState<'dark' | 'light'>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return 'light';
    }
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const update = () => setScheme(media.matches ? 'dark' : 'light');
    update();
    if (typeof media.addEventListener === 'function') {
      media.addEventListener('change', update);
      return () => media.removeEventListener('change', update);
    }
    media.addListener(update);
    return () => media.removeListener(update);
  }, []);

  return scheme;
}

function AppleWelcomeSignature({
  reducedMotion,
  osDark,
}: {
  reducedMotion: boolean | null;
  osDark: boolean;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const clipId = `welcome-sig-clip-${uid}`;
  const gradId = `welcome-sig-grad-${uid}`;
  const inkStart = osDark ? '#F8FAFC' : '#0F172A';

  return (
    <svg
      viewBox="0 0 640 84"
      className="w-full max-w-[310px] h-auto overflow-visible mx-auto shrink-0"
      role="img"
      aria-label="Internet For EveryOne"
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor={inkStart} />
          <stop offset="56%" stopColor={inkStart} />
          <stop offset="100%" stopColor={osDark ? '#60A5FA' : '#2563EB'} />
        </linearGradient>
        <clipPath id={clipId}>
          {reducedMotion ? (
            <rect x="0" y="0" width="640" height="84" />
          ) : (
            <motion.rect
              x="0"
              y="0"
              width="640"
              height="84"
              style={{ transformOrigin: '0px 42px' }}
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ duration: 1.4, delay: 0.14, ease: [0.19, 1, 0.22, 1] }}
            />
          )}
        </clipPath>
      </defs>

      <g clipPath={`url(#${clipId})`}>
        <motion.text
          x="320"
          y="50"
          textAnchor="middle"
          fill="none"
          stroke={osDark ? '#60A5FA' : '#2563EB'}
          strokeWidth="1.4"
          strokeLinecap="round"
          style={{ fontFamily: "'Great Vibes', 'Brush Script MT', cursive", fontSize: '52px' }}
          initial={reducedMotion ? { opacity: 0.25 } : { opacity: 0.85 }}
          animate={{ opacity: 0.2 }}
          transition={{ duration: 1.55, ease: [0.22, 1, 0.36, 1] }}
        >
          Internet For EveryOne
        </motion.text>

        <text
          x="320"
          y="50"
          textAnchor="middle"
          fill={`url(#${gradId})`}
          style={{ fontFamily: "'Great Vibes', 'Brush Script MT', cursive", fontSize: '52px' }}
        >
          Internet For EveryOne
        </text>
      </g>

      <motion.path
        d="M 130 68 C 234 56, 410 78, 510 61"
        fill="none"
        stroke={osDark ? '#60A5FA' : '#2563EB'}
        strokeWidth="2.3"
        strokeLinecap="round"
        initial={reducedMotion ? { pathLength: 1, opacity: 0.9 } : { pathLength: 0, opacity: 0 }}
        animate={{ pathLength: 1, opacity: 0.9 }}
        transition={
          reducedMotion
            ? undefined
            : {
                pathLength: { duration: 0.75, delay: 0.8, ease: [0.19, 1, 0.22, 1] },
                opacity: { duration: 0.25, delay: 0.8 },
              }
        }
      />
    </svg>
  );
}

const TOTAL_STEPS = 4;

export function DesktopWelcomeOnboarding({
  onGoHome,
}: {
  onGoHome?: () => void;
}) {
  const { t, dir } = useI18n();
  const prefersReducedMotion = useReducedMotion();
  const osTheme = useOsColorScheme();
  const osDark = osTheme === 'dark';
  const inElectron = isElectronEnvironment();
  const [open, setOpen] = useState(false);
  const [isPreviewMode, setIsPreviewMode] = useState(false);
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState(1);

  // Automatically show ONLY inside Desktop app on very first installation/run
  useEffect(() => {
    if (!inElectron) return;
    let active = true;
    let showTimer: number | null = null;

    void getDesktopWelcomeStatus().then((status) => {
      if (!active || status.seen) return;
      showTimer = window.setTimeout(() => {
        if (!active) return;
        setIsPreviewMode(false);
        setStep(0);
        setOpen(true);
      }, MIN_RELOAD_DISPLAY_MS + 180);
    });

    return () => {
      active = false;
      if (showTimer !== null) window.clearTimeout(showTimer);
    };
  }, [inElectron]);

  // Listen for AI Studio Admin preview trigger
  useEffect(() => {
    const onPreview = () => {
      setIsPreviewMode(true);
      setDirection(1);
      setStep(0);
      setOpen(true);
    };
    window.addEventListener(DESKTOP_WELCOME_PREVIEW_EVENT, onPreview);
    return () => window.removeEventListener(DESKTOP_WELCOME_PREVIEW_EVENT, onPreview);
  }, []);

  const handleClose = useCallback(
    async (goHome = false) => {
      if (!isPreviewMode) {
        await markDesktopWelcomeSeen();
      }
      if (goHome && onGoHome) {
        onGoHome();
      }
      setOpen(false);
    },
    [isPreviewMode, onGoHome]
  );

  const goToStep = useCallback(
    (nextStep: number) => {
      const clamped = Math.max(0, Math.min(TOTAL_STEPS - 1, nextStep));
      if (clamped === step) return;
      setDirection(clamped > step ? 1 : -1);
      setStep(clamped);
    },
    [step]
  );

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        void handleClose(false);
      } else if (e.key === 'ArrowRight') {
        if (dir === 'rtl') {
          if (step > 0) goToStep(step - 1);
        } else if (step < TOTAL_STEPS - 1) {
          goToStep(step + 1);
        }
      } else if (e.key === 'ArrowLeft') {
        if (dir === 'rtl') {
          if (step < TOTAL_STEPS - 1) goToStep(step + 1);
        } else if (step > 0) {
          goToStep(step - 1);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dir, goToStep, handleClose, open, step]);

  const slideVariants = {
    enter: (d: number) =>
      prefersReducedMotion
        ? { opacity: 0 }
        : { opacity: 0, x: d * 28, filter: 'blur(4px)' },
    center: prefersReducedMotion
      ? { opacity: 1 }
      : { opacity: 1, x: 0, filter: 'blur(0px)' },
    exit: (d: number) =>
      prefersReducedMotion
        ? { opacity: 0 }
        : { opacity: 0, x: d * -28, filter: 'blur(4px)' },
  };

  const stepHeaders = [
    {
      eyebrow: t.desktop.welcomeStep1Eyebrow,
      title: t.desktop.welcomeStep1Title,
      body: t.desktop.welcomeStep1Body,
    },
    {
      eyebrow: t.desktop.welcomeStep2Eyebrow,
      title: t.desktop.welcomeStep2Title,
      body: t.desktop.welcomeStep2Body,
    },
    {
      eyebrow: t.desktop.welcomeStep3Eyebrow,
      title: t.desktop.welcomeStep3Title,
      body: t.desktop.welcomeStep3Body,
    },
    {
      eyebrow: t.desktop.welcomeStep4Eyebrow,
      title: t.desktop.welcomeStep4Title,
      body: t.desktop.welcomeStep4Body,
    },
  ];

  const activeHeader = stepHeaders[step] || stepHeaders[0];

  // Explicit OS-theme surface classes (independent of <html> .dark toggle)
  const backdropClass = osDark
    ? 'bg-[#0B1120] text-slate-100'
    : 'bg-slate-50 text-slate-900';
  const ambientGlowClass = osDark
    ? 'bg-[radial-gradient(ellipse_75%_60%_at_50%_35%,rgba(59,130,246,0.22),transparent_70%)]'
    : 'bg-[radial-gradient(ellipse_75%_60%_at_50%_35%,rgba(37,99,235,0.11),transparent_70%)]';
  const sheetClass = osDark
    ? 'border-slate-800 bg-slate-900/95 shadow-2xl shadow-black/40'
    : 'border-slate-200/90 bg-white/95 shadow-2xl shadow-slate-900/10';
  const cardClass = osDark
    ? 'border-slate-800 bg-slate-800/45'
    : 'border-slate-200/85 bg-slate-50/80';
  const footerBarClass = osDark
    ? 'border-slate-800 bg-slate-950/60'
    : 'border-slate-200/80 bg-slate-50/85';
  const mutedTextClass = osDark ? 'text-slate-400' : 'text-slate-600';
  const subtleTextClass = osDark ? 'text-slate-300' : 'text-slate-700';
  const headingTextClass = osDark ? 'text-white' : 'text-slate-900';
  const subHeadingTextClass = osDark ? 'text-slate-100' : 'text-slate-900';
  const accentTextClass = osDark ? 'text-blue-400' : 'text-blue-600';
  const iconBadgeClass = osDark
    ? 'bg-blue-500/15 text-blue-400'
    : 'bg-blue-600/10 text-blue-600';

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-labelledby="desktop-welcome-title"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.35, ease: [0.19, 1, 0.22, 1] }}
          className={`fixed inset-0 z-[115] h-[100dvh] w-full overflow-hidden flex flex-col select-none transition-colors duration-300 ${backdropClass}`}
        >
          {/* Apple Luminous OS-Adaptive Field */}
          <div
            aria-hidden="true"
            className={`pointer-events-none fixed inset-0 ${ambientGlowClass}`}
          />

          {/* Top Bar: Frameless Window Drag + Skip + Electron Controls */}
          <div
            className={`relative z-20 h-12 sm:h-14 px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0 ${
              inElectron ? 'desktop-drag-region' : ''
            }`}
          >
            <div className="flex items-center gap-2.5">
              <BrandLogo className="h-6 sm:h-7 w-auto" forceTheme={osTheme} />
              {isPreviewMode && (
                <span className={`text-xs font-medium ${accentTextClass}`}>
                  · Admin Preview
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 desktop-no-drag">
              <button
                type="button"
                onClick={() => void handleClose(true)}
                className={`h-8 sm:h-9 px-3.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap ${
                  osDark
                    ? 'text-slate-300 hover:bg-slate-800'
                    : 'text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                {t.desktop.welcomeSkip}
              </button>

              {inElectron && (
                <div
                  className={`hidden sm:flex items-center gap-0.5 ps-1.5 border-s ${
                    osDark ? 'border-slate-800' : 'border-slate-200'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => void minimizeDesktopWindow()}
                    aria-label="Minimize window"
                    className={`w-8 h-8 inline-flex items-center justify-center rounded-lg transition-colors ${
                      osDark
                        ? 'text-slate-400 hover:bg-slate-800'
                        : 'text-slate-500 hover:bg-slate-200/70'
                    }`}
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggleMaximizeDesktopWindow()}
                    aria-label="Maximize window"
                    className={`w-8 h-8 inline-flex items-center justify-center rounded-lg transition-colors ${
                      osDark
                        ? 'text-slate-400 hover:bg-slate-800'
                        : 'text-slate-500 hover:bg-slate-200/70'
                    }`}
                  >
                    <Square className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void closeDesktopWindow()}
                    aria-label="Close window"
                    className={`w-8 h-8 inline-flex items-center justify-center rounded-lg hover:bg-red-600 hover:text-white transition-colors ${
                      osDark ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* 100% Height Center Container — Fixed Uniform Card Size Across Every Step, Zero Scroll */}
          <div className="relative z-10 flex-1 min-h-0 px-3 sm:px-6 pb-3 sm:pb-6 flex items-stretch justify-center">
            <motion.div
              initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.97, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ type: 'spring', stiffness: 250, damping: 26 }}
              className={`w-full max-w-5xl h-full rounded-3xl border backdrop-blur-2xl overflow-hidden flex flex-col transition-colors duration-300 ${sheetClass}`}
            >
              {/* Fixed-Height Uniform Step Viewport (100% flex-1 height, same dimensions across all 4 steps) */}
              <div className="flex-1 min-h-0 px-5 sm:px-9 md:px-12 py-4 sm:py-6 flex flex-col overflow-y-auto sm:overflow-hidden">
                <AnimatePresence mode="wait" custom={direction}>
                  <motion.div
                    key={step}
                    custom={direction}
                    variants={slideVariants}
                    initial="enter"
                    animate="center"
                    exit="exit"
                    transition={{ duration: 0.32, ease: [0.19, 1, 0.22, 1] }}
                    className="h-full flex flex-col justify-between gap-3 sm:gap-4"
                  >
                    {/* Step Heading */}
                    <div className="text-center max-w-2xl mx-auto space-y-1.5 shrink-0">
                      <p className={`text-xs font-semibold tracking-wide ${accentTextClass}`}>
                        {activeHeader.eyebrow}
                      </p>
                      <h1
                        id="desktop-welcome-title"
                        className={`font-display text-xl sm:text-3xl font-bold tracking-tight ${headingTextClass}`}
                        style={{ textWrap: 'balance' }}
                      >
                        {activeHeader.title}
                      </h1>
                      <p className={`text-xs sm:text-sm leading-relaxed line-clamp-2 ${subtleTextClass}`}>
                        {activeHeader.body}
                      </p>
                    </div>

                    {/* PAGE 1: Student Welcome Message + Apple Signature + Core Values */}
                    {step === 0 && (
                      <div className="flex-1 min-h-0 flex flex-col justify-evenly gap-3">
                        <AppleWelcomeSignature
                          reducedMotion={prefersReducedMotion}
                          osDark={osDark}
                        />

                        {/* Personal Welcome Letter to Students */}
                        <motion.div
                          initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: 0.12, duration: 0.32 }}
                          className={`p-3.5 sm:p-4 rounded-2xl border ${
                            osDark
                              ? 'border-blue-800/60 bg-blue-950/35'
                              : 'border-blue-200/80 bg-blue-50/75'
                          } flex items-start gap-3.5`}
                        >
                          <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                            <GraduationCap className="w-4.5 h-4.5" />
                          </div>
                          <div className="space-y-1 min-w-0">
                            <h2 className={`font-display text-sm font-bold ${subHeadingTextClass}`}>
                              {t.desktop.welcomeStudentMsgTitle}
                            </h2>
                            <p className={`text-xs sm:text-[13px] leading-relaxed ${subtleTextClass}`}>
                              {t.desktop.welcomeStudentMsgBody}
                            </p>
                          </div>
                        </motion.div>

                        {/* 3 Pillars */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          {[
                            {
                              Icon: Globe,
                              title: '100% Free & Open Access',
                              desc: 'Every course, project, and masterclass is free forever—no paywalls, no ads.',
                            },
                            {
                              Icon: ShieldCheck,
                              title: 'Original Creator Ethics',
                              desc: 'Official YouTube playback preserves 100% of views & revenue directly for educators.',
                            },
                            {
                              Icon: Sparkles,
                              title: 'Built for Deep Work',
                              desc: 'Clean desktop workspace built to turn playlists into real career fluency.',
                            },
                          ].map((item, idx) => (
                            <motion.div
                              key={item.title}
                              initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 10 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ delay: 0.16 + idx * 0.06, duration: 0.3 }}
                              className={`p-3.5 sm:p-4 rounded-2xl border space-y-1.5 ${cardClass}`}
                            >
                              <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${iconBadgeClass}`}>
                                <item.Icon className="w-4 h-4" />
                              </div>
                              <h3 className={`font-display text-xs sm:text-sm font-semibold ${subHeadingTextClass}`}>
                                {item.title}
                              </h3>
                              <p className={`text-xs leading-relaxed ${mutedTextClass}`}>
                                {item.desc}
                              </p>
                            </motion.div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* PAGE 2: Gold Content — How to Use SKILLIQ Effectively */}
                    {step === 1 && (
                      <div className="flex-1 min-h-0 grid grid-cols-1 sm:grid-cols-2 gap-3.5 content-center">
                        {[
                          {
                            num: '01',
                            Icon: Compass,
                            title: 'Choose Courses, Projects or MasterClasses',
                            desc: 'Browse structured Courses for full syllabi, Practice Projects to build real portfolios, and MasterClasses in EN, FR, ES, or AR.',
                          },
                          {
                            num: '02',
                            Icon: Layers,
                            title: 'Follow True Sequential Mastery (85% Rule)',
                            desc: 'Lessons unlock in order after you watch 85% of the active lesson—eliminating tutorial-hopping and building real mastery.',
                          },
                          {
                            num: '03',
                            Icon: FileText,
                            title: 'Pin Timestamped Study Notes',
                            desc: 'Capture formulas, code ideas, and key insights tied to the exact video second so you can jump back with one click.',
                          },
                          {
                            num: '04',
                            Icon: PlayCircle,
                            title: 'Enter Fullscreen Focus Mode',
                            desc: 'Toggle Focus Mode inside any lesson to fill your entire desktop screen, hide distractions, and study deeply.',
                          },
                        ].map((item, idx) => (
                          <motion.div
                            key={item.num}
                            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: 0.06 + idx * 0.06, duration: 0.3 }}
                            className={`p-4 sm:p-5 rounded-2xl border flex items-start gap-3.5 ${cardClass}`}
                          >
                            <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                              <item.Icon className="w-5 h-5" />
                            </div>
                            <div className="space-y-1 min-w-0">
                              <p className={`text-xs font-mono tabular-nums font-semibold ${accentTextClass}`}>
                                {item.num} · {item.title}
                              </p>
                              <p className={`text-xs sm:text-[13px] leading-relaxed ${mutedTextClass}`}>
                                {item.desc}
                              </p>
                            </div>
                          </motion.div>
                        ))}
                      </div>
                    )}

                    {/* PAGE 3: Gold Content — Ecosystem Superpowers Inside SKILLIQ */}
                    {step === 2 && (
                      <div className="flex-1 min-h-0 grid grid-cols-1 sm:grid-cols-2 gap-3.5 content-center">
                        {[
                          {
                            Icon: WifiOff,
                            title: 'Offline Queue & Smart Cloud Sync',
                            desc: 'If Wi-Fi drops mid-study, SKILLIQ queues your completed progress and notes locally and syncs automatically once back online.',
                          },
                          {
                            Icon: Award,
                            title: 'XP Streaks & Verifiable Certificates',
                            desc: 'Track daily study minutes, maintain learning streaks, and earn Course & Practice Project certificates with public verification IDs.',
                          },
                          {
                            Icon: MessageSquare,
                            title: 'Peer Directory, Study Groups & Help Desk',
                            desc: 'Discover learners, start 1-on-1 chats or study groups in Community, follow Original Creators, and contact Help Desk anytime.',
                          },
                          {
                            Icon: Download,
                            title: 'SHA-256 Verified Auto-Updates',
                            desc: 'Receive animated desktop update notifications, cryptographic SHA-256 package verification, and clear What’s New guides.',
                          },
                        ].map((item, idx) => (
                          <motion.div
                            key={item.title}
                            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: 0.06 + idx * 0.06, duration: 0.3 }}
                            className={`p-4 sm:p-5 rounded-2xl border flex items-start gap-3.5 ${cardClass}`}
                          >
                            <div
                              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                                osDark
                                  ? 'bg-blue-600/20 text-blue-400'
                                  : 'bg-slate-900 text-white'
                              }`}
                            >
                              <item.Icon className="w-5 h-5" />
                            </div>
                            <div className="space-y-1 min-w-0">
                              <h2 className={`font-display text-sm font-semibold ${subHeadingTextClass}`}>
                                {item.title}
                              </h2>
                              <p className={`text-xs sm:text-[13px] leading-relaxed ${mutedTextClass}`}>
                                {item.desc}
                              </p>
                            </div>
                          </motion.div>
                        ))}
                      </div>
                    )}

                    {/* PAGE 4: Thank You Students Message + Quick Habits + Right-Bottom ATLAS */}
                    {step === 3 && (
                      <div className="flex-1 min-h-0 flex flex-col justify-between gap-3">
                        <div className="flex-1 flex flex-col justify-evenly gap-3">
                          {/* Heartfelt Thank-You Message to Students */}
                          <motion.div
                            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: 0.06, duration: 0.32 }}
                            className={`p-4 sm:p-5 rounded-2xl border ${
                              osDark
                                ? 'border-emerald-800/60 bg-emerald-950/30'
                                : 'border-emerald-200/90 bg-emerald-50/75'
                            } flex items-start gap-3.5`}
                          >
                            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                              <HeartHandshake className="w-5 h-5" />
                            </div>
                            <div className="space-y-1 min-w-0">
                              <h2 className={`font-display text-sm sm:text-base font-bold ${subHeadingTextClass}`}>
                                {t.desktop.welcomeThanksTitle}
                              </h2>
                              <p className={`text-xs sm:text-[13px] leading-relaxed ${subtleTextClass}`}>
                                {t.desktop.welcomeThanksBody}
                              </p>
                            </div>
                          </motion.div>

                          {/* Three Daily Mastery Habits */}
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            {[
                              { Icon: Search, keys: 'Ctrl + K', label: 'Instant Course Search' },
                              { Icon: Maximize2, keys: 'Focus Mode', label: 'Fullscreen Classroom' },
                              { Icon: Flame, keys: 'Daily Goal', label: 'Build Your XP Streak' },
                            ].map((shortcut, idx) => (
                              <motion.div
                                key={shortcut.label}
                                initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ delay: 0.12 + idx * 0.06, duration: 0.28 }}
                                className={`p-3.5 sm:p-4 rounded-2xl border text-center space-y-1.5 ${cardClass}`}
                              >
                                <div className={`w-8 h-8 mx-auto rounded-xl flex items-center justify-center ${iconBadgeClass}`}>
                                  <shortcut.Icon className="w-4 h-4" />
                                </div>
                                <p className={`font-mono text-xs font-semibold ${subHeadingTextClass}`}>
                                  {shortcut.keys}
                                </p>
                                <p className={`text-xs ${mutedTextClass}`}>{shortcut.label}</p>
                              </motion.div>
                            ))}
                          </div>
                        </div>

                        {/* Last Page Bottom Strip: Mission left + "built by : ATLAS" right-bottom */}
                        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 shrink-0">
                          <div className={`inline-flex items-center gap-2 text-xs font-medium ${mutedTextClass}`}>
                            <BookOpen className="w-3.5 h-3.5 shrink-0" />
                            <Users className="w-3.5 h-3.5 shrink-0" />
                            <span>SKILLIQ Desktop · Internet For EveryOne</span>
                          </div>

                          <div dir="ltr" className="ml-auto text-right text-xs font-medium">
                            <span className={mutedTextClass}>built by : </span>
                            <a
                              href="https://atlasvcard.vercel.app/"
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`font-semibold transition-colors hover:underline ${accentTextClass}`}
                            >
                              ATLAS
                            </a>
                          </div>
                        </div>
                      </div>
                    )}
                  </motion.div>
                </AnimatePresence>
              </div>

              {/* Apple-Style Footer Stepper Bar */}
              <div
                className={`h-16 shrink-0 px-5 sm:px-9 border-t flex items-center justify-between gap-4 transition-colors duration-300 ${footerBarClass}`}
              >
                <div className="min-w-[96px]">
                  {step > 0 ? (
                    <button
                      type="button"
                      onClick={() => goToStep(step - 1)}
                      className={`h-9 sm:h-10 px-4 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                        osDark
                          ? 'border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200'
                          : 'border-slate-200 bg-white hover:bg-slate-100 text-slate-700'
                      }`}
                    >
                      <ArrowLeft className="w-3.5 h-3.5 rtl:rotate-180" />
                      <span>{t.desktop.welcomeBack}</span>
                    </button>
                  ) : (
                    <span className={`font-mono tabular-nums text-xs ${mutedTextClass}`}>
                      1 / {TOTAL_STEPS}
                    </span>
                  )}
                </div>

                {/* Clickable Step Progress Dots */}
                <div className="flex items-center gap-2" role="tablist" aria-label="Onboarding steps">
                  {Array.from({ length: TOTAL_STEPS }).map((_, idx) => {
                    const active = idx === step;
                    return (
                      <button
                        key={idx}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        aria-label={`Step ${idx + 1}`}
                        onClick={() => goToStep(idx)}
                        className={`h-2.5 rounded-full transition-all duration-300 ${
                          active
                            ? 'w-7 bg-blue-600'
                            : osDark
                              ? 'w-2.5 bg-slate-700 hover:bg-slate-600'
                              : 'w-2.5 bg-slate-300 hover:bg-slate-400'
                        }`}
                      />
                    );
                  })}
                </div>

                <div className="min-w-[120px] flex justify-end">
                  {step < TOTAL_STEPS - 1 ? (
                    <button
                      type="button"
                      onClick={() => goToStep(step + 1)}
                      className="h-9 sm:h-10 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm transition-colors whitespace-nowrap"
                    >
                      <span>{t.desktop.welcomeContinue}</span>
                      <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleClose(true)}
                      className="h-9 sm:h-10 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm transition-colors whitespace-nowrap"
                    >
                      <span>{t.desktop.welcomeGetStarted}</span>
                      <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
