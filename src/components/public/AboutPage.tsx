import React, { useMemo } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BadgeCheck,
  BookOpen,
  CheckCircle2,
  FolderGit2,
  Globe,
  Layers,
  PlaySquare,
  Sparkles,
  Video,
} from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import { usePlatform } from '../../contexts/PlatformContext.tsx';
import { countPublishedActiveCreators, isProjectCourse } from '../../shared/learning.ts';
import type { AppRoute } from '../../shared/types.ts';

interface AboutPageProps {
  onNavigate: (route: AppRoute) => void;
  onBack: () => void;
}

export function AboutPage({ onNavigate, onBack }: AboutPageProps) {
  const { t } = useI18n();
  const prefersReducedMotion = useReducedMotion();
  const { courses, masterclasses } = usePlatform();

  const metrics = useMemo(() => {
    const publishedCoursesList = courses.filter(
      (c) => c.status === 'published' && !isProjectCourse(c)
    );
    const publishedProjectsList = courses.filter(
      (c) => c.status === 'published' && isProjectCourse(c)
    );
    const publishedMasterclassesList = masterclasses.filter((m) => m.status === 'published');
    const activeCreatorsCount = countPublishedActiveCreators(
      publishedCoursesList,
      publishedProjectsList,
      publishedMasterclassesList
    );

    return {
      coursesCount: publishedCoursesList.length,
      projectsCount: publishedProjectsList.length,
      masterclassesCount: publishedMasterclassesList.length,
      activeCreatorsCount,
    };
  }, [courses, masterclasses]);

  const pillars = [
    {
      title: t.publicPages.aboutPillar1Title,
      body: t.publicPages.aboutPillar1Body,
      icon: <Layers className="w-5 h-5 text-blue-600 dark:text-blue-400" />,
      bg: 'bg-blue-500/10 border-blue-500/20',
    },
    {
      title: t.publicPages.aboutPillar2Title,
      body: t.publicPages.aboutPillar2Body,
      icon: <Award className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />,
      bg: 'bg-emerald-500/10 border-emerald-500/20',
    },
    {
      title: t.publicPages.aboutPillar3Title,
      body: t.publicPages.aboutPillar3Body,
      icon: <Video className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />,
      bg: 'bg-indigo-500/10 border-indigo-500/20',
    },
    {
      title: t.publicPages.aboutPillar4Title,
      body: t.publicPages.aboutPillar4Body,
      icon: <Globe className="w-5 h-5 text-amber-600 dark:text-amber-400" />,
      bg: 'bg-amber-500/10 border-amber-500/20',
    },
  ];

  const steps = [
    {
      num: '01',
      title: t.publicPages.aboutStep1Title,
      body: t.publicPages.aboutStep1Body,
      icon: <BookOpen className="w-4 h-4 text-blue-600 dark:text-blue-400" />,
    },
    {
      num: '02',
      title: t.publicPages.aboutStep2Title,
      body: t.publicPages.aboutStep2Body,
      icon: <CheckCircle2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />,
    },
    {
      num: '03',
      title: t.publicPages.aboutStep3Title,
      body: t.publicPages.aboutStep3Body,
      icon: <Award className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />,
    },
  ];

  return (
    <div className="w-full overflow-x-clip bg-slate-50 dark:bg-[#060913] text-slate-900 dark:text-slate-100">
      {/* FULL-BLEED EDITORIAL HERO */}
      <section className="relative overflow-hidden border-b border-slate-200/80 dark:border-white/[0.08]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_75%_55%_at_50%_-15%,rgba(37,99,235,0.16),transparent_70%)] dark:bg-[radial-gradient(ellipse_75%_55%_at_50%_-15%,rgba(59,130,246,0.22),transparent_70%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,rgba(148,163,184,0.08)_1px,transparent_1px),linear-gradient(to_bottom,rgba(148,163,184,0.08)_1px,transparent_1px)] dark:bg-[linear-gradient(to_right,rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.03)_1px,transparent_1px)] bg-[size:64px_64px] [mask-image:radial-gradient(ellipse_at_center,black_40%,transparent_80%)]"
        />

        <div className="relative z-10 w-full max-w-[1440px] mx-auto px-4 sm:px-8 md:px-10 lg:px-14 pt-6 sm:pt-10 pb-14 sm:pb-20 space-y-10">
          <div>
            <button
              type="button"
              onClick={onBack}
              className="h-9 px-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-white/[0.04] hover:bg-white dark:hover:bg-white/[0.08] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 backdrop-blur-sm transition-colors"
            >
              <ArrowLeft aria-hidden="true" className="w-4 h-4 rtl:rotate-180" />
              <span>{t.common.back}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4 }}
              className="lg:col-span-7 space-y-6"
            >
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl border border-blue-200/80 dark:border-blue-500/25 bg-blue-50/90 dark:bg-blue-500/10 text-xs font-semibold text-blue-700 dark:text-blue-300">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>{t.publicPages.aboutBadge}</span>
              </div>

              <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-[1.06] text-slate-900 dark:text-white text-balance">
                {t.publicPages.aboutTitle}
              </h1>

              <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
                {t.publicPages.aboutSubtitle}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onNavigate('explore')}
                  className="min-h-[46px] px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center gap-2 shadow-lg shadow-blue-600/20 transition-all hover:scale-[1.02]"
                >
                  <BookOpen className="w-4 h-4 shrink-0" />
                  <span>{t.publicPages.aboutCtaExplore}</span>
                  <ArrowRight className="w-4 h-4 shrink-0 rtl:rotate-180" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('creator-program')}
                  className="min-h-[46px] px-6 py-2.5 rounded-xl border border-slate-300 dark:border-white/15 bg-white/90 dark:bg-white/[0.05] hover:bg-slate-100 dark:hover:bg-white/[0.1] text-slate-800 dark:text-white text-sm font-semibold inline-flex items-center gap-2 backdrop-blur-sm transition-colors"
                >
                  <BadgeCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>{t.publicPages.aboutCtaCreator}</span>
                </button>
              </div>
            </motion.div>

            {/* Right: Live Verified Platform Snapshot */}
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.08 }}
              className="lg:col-span-5"
            >
              <div className="rounded-3xl border border-slate-200/90 dark:border-white/10 bg-white/90 dark:bg-slate-900/80 backdrop-blur-md p-6 sm:p-7 shadow-xl shadow-slate-900/5 dark:shadow-none space-y-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-sm font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {t.publicPages.aboutLiveStatsTitle}
                  </h2>
                  <span className="text-[11px] font-mono text-blue-600 dark:text-blue-400">
                    SKILLIQ
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3.5">
                  <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/80 dark:bg-white/[0.03] p-4 space-y-1.5">
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <BookOpen className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                      <span>{t.publicPages.aboutMetricCourses}</span>
                    </div>
                    <p className="font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                      {metrics.coursesCount}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/80 dark:bg-white/[0.03] p-4 space-y-1.5">
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <FolderGit2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                      <span>{t.publicPages.aboutMetricProjects}</span>
                    </div>
                    <p className="font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                      {metrics.projectsCount}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/80 dark:bg-white/[0.03] p-4 space-y-1.5">
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <PlaySquare className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>{t.publicPages.aboutMetricMasterclasses}</span>
                    </div>
                    <p className="font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                      {metrics.masterclassesCount}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/80 dark:bg-white/[0.03] p-4 space-y-1.5">
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <BadgeCheck className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                      <span>{t.publicPages.aboutMetricCreators}</span>
                    </div>
                    <p className="font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                      {metrics.activeCreatorsCount}
                    </p>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* MISSION MANIFESTO */}
      <section className="w-full max-w-[1440px] mx-auto px-4 sm:px-8 md:px-10 lg:px-14 py-12 sm:py-16">
        <div className="rounded-3xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-slate-900/70 p-6 sm:p-10 lg:p-12 space-y-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
            {t.publicPages.aboutMissionTitle}
          </p>
          <p className="text-base sm:text-xl text-slate-700 dark:text-slate-200 leading-relaxed max-w-4xl">
            {t.publicPages.aboutMissionBody}
          </p>
        </div>
      </section>

      {/* FOUR ARCHITECTURAL PILLARS */}
      <section className="w-full max-w-[1440px] mx-auto px-4 sm:px-8 md:px-10 lg:px-14 pb-12 sm:pb-16">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6">
          {pillars.map((pillar) => (
            <article
              key={pillar.title}
              className="rounded-3xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-slate-900/70 p-6 sm:p-8 space-y-4 transition-colors hover:border-blue-500/40"
            >
              <div
                className={`w-12 h-12 rounded-2xl border flex items-center justify-center ${pillar.bg}`}
              >
                {pillar.icon}
              </div>
              <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                {pillar.title}
              </h2>
              <p className="text-sm sm:text-[15px] text-slate-600 dark:text-slate-300 leading-relaxed">
                {pillar.body}
              </p>
            </article>
          ))}
        </div>
      </section>

      {/* HOW IT WORKS WORKFLOW */}
      <section className="border-t border-slate-200/80 dark:border-white/[0.08] bg-white/60 dark:bg-white/[0.02]">
        <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-8 md:px-10 lg:px-14 py-12 sm:py-16 space-y-8">
          <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            {t.publicPages.aboutWorkflowTitle}
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {steps.map((step) => (
              <div
                key={step.num}
                className="rounded-2xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-slate-900/80 p-6 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold tabular-nums text-blue-600 dark:text-blue-400">
                    {step.num}
                  </span>
                  <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-white/[0.06] flex items-center justify-center">
                    {step.icon}
                  </div>
                </div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  {step.title}
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {step.body}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
