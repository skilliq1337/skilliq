import React, { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  FolderGit2,
  Home,
  Lock,
  Play,
  Search,
  Wifi,
} from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import { usePlatform } from '../../contexts/PlatformContext.tsx';
import { resolveAssetUrl } from '../../lib/assetUrl.ts';
import { BrandLogo } from '../common/BrandLogo.tsx';

type ShowcaseDevice = 'desktop' | 'web' | 'mobile';

export function DeviceMockup() {
  const { t } = useI18n();
  const { courses, masterclasses } = usePlatform();
  const prefersReducedMotion = useReducedMotion();

  const [focusedDevice, setFocusedDevice] = useState<ShowcaseDevice>('desktop');
  const [tilt, setTilt] = useState({ x: 0, y: 0 });

  const publishedCourses = [...courses]
    .filter((c) => c.status === 'published')
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const publishedMasterclasses = [...masterclasses]
    .filter((m) => m.status === 'published')
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const primaryCourse = publishedCourses[0];
  const secondaryCourse = publishedCourses[1];
  const primaryMasterclass = publishedMasterclasses[0];

  const desktopCoverUrl = resolveAssetUrl(
    primaryCourse?.thumbnailUrl || '/src/assets/images/course_cover_systems_1796138655640.jpg'
  );
  const webCoverOne = desktopCoverUrl;
  const webTitleOne = primaryCourse?.title || t.nav.courses;
  const webCoverTwo = resolveAssetUrl(
    primaryMasterclass?.thumbnailUrl ||
      secondaryCourse?.thumbnailUrl ||
      '/src/assets/images/hero_academy_studio_1796138655690.jpg'
  );
  const webTitleTwo =
    primaryMasterclass?.title || secondaryCourse?.title || t.nav.masterclasses;
  const desktopCourseTitle =
    primaryCourse?.title || t.desktopLanding.deviceLessonLabel;

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (prefersReducedMotion) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width - 0.5;
    const relY = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      x: Math.max(-1, Math.min(1, relX)) * 10,
      y: Math.max(-1, Math.min(1, relY)) * 8,
    });
  };

  const resetTilt = () => {
    setTilt({ x: 0, y: 0 });
  };

  return (
    <div
      onPointerMove={handlePointerMove}
      onPointerLeave={resetTilt}
      className="relative w-full max-w-[1160px] mx-auto pt-4 sm:pt-6"
    >
      {/* Interactive Focus Tabs (particularly handy on mobile/tablet, crisp on desktop too) */}
      <div className="flex items-center justify-center mb-6 sm:mb-8">
        <div
          role="tablist"
          aria-label="Platform device preview"
          className="inline-flex items-center gap-1 p-1 rounded-xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.04] backdrop-blur-md"
        >
          {(
            [
              { id: 'desktop', label: t.desktopLanding.deviceDesktopTab },
              { id: 'web', label: t.desktopLanding.deviceWebTab },
              { id: 'mobile', label: t.desktopLanding.deviceMobileTab },
            ] as const
          ).map((tab) => {
            const active = focusedDevice === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFocusedDevice(tab.id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 dark:bg-blue-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Layered Spatial Hardware Stage */}
      <div className="relative min-h-[460px] sm:min-h-[490px] lg:min-h-[510px] flex items-center justify-center">
        {/* Soft Architectural Ambient Spotlight */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-10 top-6 bottom-6 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(37,99,235,0.22),rgba(79,70,229,0.08)_48%,transparent_72%)] blur-2xl"
        />

        {/* 1. LAPTOP — SKILLIQ DESKTOP */}
        <motion.div
          animate={
            prefersReducedMotion
              ? undefined
              : {
                  x: tilt.x * -0.45,
                  y: tilt.y * -0.45 + (focusedDevice === 'desktop' ? -4 : 4),
                  scale: focusedDevice === 'desktop' ? 1 : 0.96,
                }
          }
          transition={{ type: 'spring', stiffness: 120, damping: 20 }}
          className={`relative w-full max-w-[680px] transition-opacity duration-300 ${
            focusedDevice === 'desktop'
              ? 'z-40 opacity-100'
              : 'hidden lg:block lg:z-10 lg:opacity-80'
          }`}
        >
          <div className="rounded-2xl border border-slate-800/80 dark:border-white/15 bg-[#0A0F1E] shadow-[0_30px_90px_-20px_rgba(2,6,23,0.75)] overflow-hidden">
            {/* Desktop Window Chrome */}
            <div className="h-9 px-4 border-b border-white/[0.07] bg-[#0F1629] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-slate-600/80" />
                <span className="w-2.5 h-2.5 rounded-full bg-slate-600/80" />
                <span className="w-2.5 h-2.5 rounded-full bg-slate-600/80" />
              </div>
              <div className="flex items-center gap-2 text-[11px] font-medium text-slate-300">
                <BrandLogo iconOnly className="w-4 h-4" />
                <span>SKILLIQ Desktop</span>
              </div>
              <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-white/[0.06] text-[10px] font-mono text-slate-400">
                <Search className="w-3 h-3" />
                <span>⌘K</span>
              </div>
            </div>

            {/* Inside SKILLIQ Desktop Workspace */}
            <div className="grid grid-cols-12 min-h-[265px] sm:min-h-[325px]">
              {/* Left Video Stage */}
              <div className="col-span-12 sm:col-span-8 p-4 sm:p-5 flex flex-col justify-between bg-[#080D1B]">
                <div className="relative aspect-[16/9] rounded-xl overflow-hidden border border-white/10 bg-slate-900">
                  <img
                    src={desktopCoverUrl}
                    alt={desktopCourseTitle}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover opacity-85"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/25 to-transparent" />
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="w-12 h-12 rounded-full bg-blue-600/95 text-white flex items-center justify-center shadow-lg shadow-blue-600/30">
                      <Play className="w-5 h-5 fill-current ms-0.5" />
                    </div>
                  </div>
                  <div className="absolute bottom-3 inset-x-3 flex items-end justify-between gap-2 text-start">
                    <div className="min-w-0">
                      <p className="text-[10px] font-medium text-blue-300">
                        {t.desktopLanding.devicePlayerLabel}
                      </p>
                      <p className="text-xs sm:text-sm font-semibold text-white truncate">
                        {desktopCourseTitle}
                      </p>
                    </div>
                    <span className="font-mono tabular-nums text-[10px] text-slate-300 shrink-0">
                      84%
                    </span>
                  </div>
                </div>

                {/* Progress Bar Strip */}
                <div className="mt-3.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>{t.desktopLanding.deviceProgressLabel}</span>
                    <span className="font-mono tabular-nums text-slate-200">12 / 14</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div className="h-full w-4/5 rounded-full bg-gradient-to-r from-blue-500 to-indigo-400" />
                  </div>
                </div>
              </div>

              {/* Right Sequential Syllabus Sidebar */}
              <div className="hidden sm:flex sm:col-span-4 border-s border-white/[0.07] bg-[#0B1222] p-4 flex-col justify-between text-start">
                <div className="space-y-3">
                  <p className="text-[11px] font-semibold text-slate-300">
                    {t.learning.syllabus}
                  </p>
                  <div className="space-y-2">
                    {[
                      { num: '01', done: true },
                      { num: '02', done: true },
                      { num: '03', active: true },
                      { num: '04', done: false },
                    ].map((lesson) => (
                      <div
                        key={lesson.num}
                        className={`p-2 rounded-lg border text-[11px] flex items-center gap-2 ${
                          lesson.active
                            ? 'border-blue-500/50 bg-blue-600/15 text-white'
                            : 'border-white/[0.06] bg-white/[0.02] text-slate-400'
                        }`}
                      >
                        <CheckCircle2
                          className={`w-3.5 h-3.5 shrink-0 ${
                            lesson.done
                              ? 'text-emerald-400'
                              : lesson.active
                              ? 'text-blue-400'
                              : 'text-slate-600'
                          }`}
                        />
                        <span className="font-mono tabular-nums">{lesson.num}</span>
                        <span className="truncate flex-1 h-2 rounded bg-white/10" />
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-3 border-t border-white/[0.07] flex items-center justify-between text-[10px] text-slate-400">
                  <span>{t.desktopLanding.deviceStreakLabel}</span>
                  <Award className="w-3.5 h-3.5 text-amber-400" />
                </div>
              </div>
            </div>
          </div>

          {/* Sleek Hardware Laptop Base Lip */}
          <div
            aria-hidden="true"
            className="mx-auto w-[104%] -ms-[2%] h-3 rounded-b-xl bg-gradient-to-b from-slate-700 to-slate-800 border-t border-slate-500/40 shadow-lg"
          />
        </motion.div>

        {/* 2. BROWSER WINDOW — SKILLIQ WEB */}
        <motion.div
          animate={
            prefersReducedMotion
              ? undefined
              : {
                  x: tilt.x * 0.7,
                  y:
                    tilt.y * 0.65 +
                    (focusedDevice === 'web' ? -6 : 0),
                }
          }
          transition={{ type: 'spring', stiffness: 110, damping: 19 }}
          className={`w-full max-w-[540px] lg:max-w-[390px] xl:max-w-[430px] lg:absolute lg:start-0 lg:bottom-4 transition-all duration-300 ${
            focusedDevice === 'web'
              ? 'relative z-40 opacity-100'
              : 'hidden lg:block lg:z-20 lg:opacity-85 hover:lg:opacity-100'
          }`}
        >
          <div className="rounded-2xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#0D1426] shadow-[0_24px_70px_-18px_rgba(15,23,42,0.45)] overflow-hidden">
            {/* Browser Address Chrome */}
            <div className="h-9 px-3 border-b border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#111A30] flex items-center gap-2.5">
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-slate-300 dark:bg-slate-600" />
                <span className="w-2 h-2 rounded-full bg-slate-300 dark:bg-slate-600" />
                <span className="w-2 h-2 rounded-full bg-slate-300 dark:bg-slate-600" />
              </div>
              <div className="flex-1 h-6 px-2.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 flex items-center gap-1.5 text-[10px] font-mono text-slate-600 dark:text-slate-300 truncate">
                <Lock className="w-2.5 h-2.5 text-emerald-500 shrink-0" />
                <span className="truncate">skilliq1337.online</span>
              </div>
            </div>

            {/* Web Catalog Preview */}
            <div className="p-3.5 sm:p-4 space-y-3 text-start">
              <div className="flex items-center justify-between gap-2">
                <BrandLogo className="h-5 w-auto" />
                <div className="flex items-center gap-2.5 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                  <span className="text-blue-600 dark:text-blue-400">{t.nav.courses}</span>
                  <span>{t.nav.projects}</span>
                  <span>{t.nav.masterclasses}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-slate-200 dark:border-white/10 overflow-hidden bg-slate-50 dark:bg-slate-900/80">
                  <div className="aspect-[16/10] bg-slate-800 overflow-hidden">
                    <img
                      src={webCoverOne}
                      alt={webTitleOne}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-2 space-y-1">
                    <p className="text-[10px] font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {webTitleOne}
                    </p>
                    <div className="h-1 rounded-full bg-blue-600/20 overflow-hidden">
                      <div className="h-full w-2/3 bg-blue-600 rounded-full" />
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-white/10 overflow-hidden bg-slate-50 dark:bg-slate-900/80">
                  <div className="aspect-[16/10] bg-slate-800 overflow-hidden">
                    <img
                      src={webCoverTwo}
                      alt={webTitleTwo}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-2 space-y-1">
                    <p className="text-[10px] font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {webTitleTwo}
                    </p>
                    <div className="h-1 rounded-full bg-indigo-500/20 overflow-hidden">
                      <div className="h-full w-1/2 bg-indigo-500 rounded-full" />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </motion.div>

        {/* 3. SMARTPHONE — SKILLIQ MOBILE */}
        <motion.div
          animate={
            prefersReducedMotion
              ? undefined
              : {
                  x: tilt.x * 0.9,
                  y:
                    tilt.y * 0.8 +
                    (focusedDevice === 'mobile' ? -6 : 2),
                  scale: focusedDevice === 'mobile' ? 1.03 : 0.98,
                }
          }
          transition={{ type: 'spring', stiffness: 130, damping: 18 }}
          className={`w-[224px] sm:w-[238px] lg:absolute lg:end-3 lg:bottom-1 transition-all duration-300 ${
            focusedDevice === 'mobile'
              ? 'relative z-40 opacity-100'
              : 'hidden lg:block lg:z-30 lg:opacity-90 hover:lg:opacity-100'
          }`}
        >
          <div className="relative">
            {/* Hardware Side Buttons — Left (Action + Volume) */}
            <div
              aria-hidden="true"
              className="absolute -start-[2.5px] top-[72px] w-[3px] h-4 rounded-s-sm bg-slate-500/90"
            />
            <div
              aria-hidden="true"
              className="absolute -start-[2.5px] top-[102px] w-[3px] h-9 rounded-s-sm bg-slate-500/90"
            />
            <div
              aria-hidden="true"
              className="absolute -start-[2.5px] top-[146px] w-[3px] h-9 rounded-s-sm bg-slate-500/90"
            />
            {/* Hardware Side Button — Right (Power) */}
            <div
              aria-hidden="true"
              className="absolute -end-[2.5px] top-[116px] w-[3px] h-14 rounded-e-sm bg-slate-500/90"
            />

            {/* Titanium Outer Chassis */}
            <div className="rounded-[40px] p-[3px] bg-gradient-to-b from-slate-500/80 via-slate-700 to-slate-800 shadow-[0_32px_80px_-16px_rgba(2,6,23,0.78),0_0_0_1px_rgba(255,255,255,0.08)]">
              {/* Slim Inner OLED Bezel */}
              <div className="rounded-[37px] bg-[#04060C] p-[7px]">
                {/* Edge-to-Edge OLED Screen (True ~9:19 Smartphone Aspect) */}
                <div className="rounded-[30px] bg-[#070B16] text-white overflow-hidden relative h-[438px] sm:h-[462px] flex flex-col justify-between ring-1 ring-inset ring-white/[0.08]">
                  {/* Realistic iOS/Android Status Bar + Dynamic Island */}
                  <div className="px-4 pt-2.5 pb-1.5 flex items-center justify-between gap-1 shrink-0">
                    <span className="text-[9.5px] font-semibold tracking-tight tabular-nums text-white/95 w-8 text-start">
                      9:41
                    </span>

                    {/* Dynamic Island Pill + Optical Camera Lens */}
                    <div
                      aria-hidden="true"
                      className="w-[68px] h-[18px] rounded-full bg-black border border-white/[0.06] flex items-center justify-end px-1.5 shadow-inner shrink-0"
                    >
                      <span className="w-2.5 h-2.5 rounded-full bg-[#0B1736] ring-1 ring-white/10 flex items-center justify-center">
                        <span className="w-1 h-1 rounded-full bg-blue-400/60" />
                      </span>
                    </div>

                    {/* Signal + Wi-Fi + Battery */}
                    <div
                      aria-hidden="true"
                      className="flex items-center justify-end gap-1 w-8 text-white/90"
                    >
                      <div className="flex items-end gap-[1.5px] h-2">
                        <span className="w-[1.5px] h-[3px] rounded-[0.5px] bg-white" />
                        <span className="w-[1.5px] h-[4.5px] rounded-[0.5px] bg-white" />
                        <span className="w-[1.5px] h-[6px] rounded-[0.5px] bg-white" />
                        <span className="w-[1.5px] h-[7.5px] rounded-[0.5px] bg-white/50" />
                      </div>
                      <Wifi className="w-2.5 h-2.5" />
                      <div className="w-3.5 h-[8px] rounded-[2px] border border-white/60 p-[1px] flex items-center">
                        <div className="w-full h-full rounded-[0.5px] bg-emerald-400" />
                      </div>
                    </div>
                  </div>

                  {/* Mobile App Header */}
                  <div className="px-3.5 py-2 border-b border-white/[0.06] flex items-center justify-between shrink-0">
                    <div className="flex items-center gap-1.5">
                      <BrandLogo iconOnly className="w-4 h-4" />
                      <span className="font-display text-[11px] font-bold tracking-tight">
                        SKILLIQ
                      </span>
                    </div>
                    <span className="font-mono tabular-nums text-[9.5px] font-semibold text-blue-400">
                      1,240 XP
                    </span>
                  </div>

                  {/* Mobile App Content Body */}
                  <div className="flex-1 p-3 space-y-2.5 text-start overflow-hidden flex flex-col justify-between">
                    {/* Active Lesson Player Card */}
                    <div className="rounded-xl overflow-hidden border border-white/10 bg-[#0C1324]">
                      <div className="aspect-[16/9] relative bg-slate-900">
                        <img
                          src={desktopCoverUrl}
                          alt={desktopCourseTitle}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover opacity-85"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/20 to-transparent" />
                        <div className="absolute inset-0 flex items-center justify-center">
                          <div className="w-8 h-8 rounded-full bg-blue-600/95 text-white flex items-center justify-center shadow-md shadow-blue-600/35">
                            <Play className="w-3.5 h-3.5 fill-current ms-0.5" />
                          </div>
                        </div>
                        <div className="absolute bottom-1.5 inset-x-2.5 flex items-center justify-between text-[9px] font-mono tabular-nums text-slate-200">
                          <span>12 / 14</span>
                          <span>84%</span>
                        </div>
                      </div>
                      <div className="p-2.5 space-y-1">
                        <p className="text-[9px] font-semibold text-blue-400">
                          {t.desktopLanding.devicePlayerLabel}
                        </p>
                        <p className="text-[11px] font-semibold text-white truncate">
                          {desktopCourseTitle}
                        </p>
                        <div className="h-1 rounded-full bg-white/10 overflow-hidden pt-0">
                          <div className="h-full w-4/5 rounded-full bg-gradient-to-r from-blue-500 to-indigo-400" />
                        </div>
                      </div>
                    </div>

                    {/* Compact Lesson Queue Rows */}
                    <div className="space-y-1.5">
                      <div className="px-2.5 py-2 rounded-lg border border-white/[0.06] bg-white/[0.025] flex items-center gap-2 text-[10px] text-slate-300">
                        <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                        <span className="font-mono tabular-nums text-slate-400">01</span>
                        <span className="flex-1 h-1.5 rounded-full bg-white/15" />
                      </div>
                      <div className="px-2.5 py-2 rounded-lg border border-blue-500/45 bg-blue-600/15 flex items-center gap-2 text-[10px] text-white">
                        <Play className="w-3 h-3 text-blue-400 fill-current shrink-0" />
                        <span className="font-mono tabular-nums text-blue-300">02</span>
                        <span className="flex-1 h-1.5 rounded-full bg-blue-300/35" />
                      </div>
                    </div>

                    {/* Streak & Sync Status Card */}
                    <div className="p-2.5 rounded-xl bg-white/[0.04] border border-white/[0.07] space-y-1.5">
                      <div className="flex items-center justify-between text-[9.5px] text-slate-300">
                        <span className="truncate">{t.desktopLanding.deviceStreakLabel}</span>
                        <span className="font-mono tabular-nums text-emerald-400 shrink-0">
                          100%
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                        <div className="h-full w-full rounded-full bg-emerald-500" />
                      </div>
                    </div>
                  </div>

                  {/* Mobile Bottom Tab Bar + Home Indicator */}
                  <div className="border-t border-white/[0.07] bg-[#080D1B] shrink-0">
                    <div className="px-5 pt-2 pb-1.5 flex items-center justify-between text-slate-400">
                      <Home className="w-3.5 h-3.5 text-blue-400" />
                      <BookOpen className="w-3.5 h-3.5" />
                      <FolderGit2 className="w-3.5 h-3.5" />
                      <Award className="w-3.5 h-3.5" />
                    </div>
                    <div aria-hidden="true" className="pb-1.5 pt-0.5 flex justify-center">
                      <div className="w-20 h-[3.5px] rounded-full bg-white/35" />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      </div>

      <p className="mt-4 text-center text-xs text-slate-500 dark:text-slate-400">
        {t.desktopLanding.deviceSyncNote}
      </p>
    </div>
  );
}
