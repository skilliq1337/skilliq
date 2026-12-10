import React, { useMemo } from 'react';
import { BadgeCheck } from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import { CERTIFICATE_LOCALE_STRINGS } from '../../shared/certificateLocales.ts';
import type { AppLanguage, CertificateDesignType } from '../../shared/types.ts';
import { ProjectCertificateMockup } from './ProjectCertificateMockup.tsx';

interface CertificateTemplateMockupProps {
  studentName: string;
  courseTitle: string;
  creatorName: string;
  issuedAt: string;
  certificateId: string;
  lessonCount?: number;
  certificateType?: CertificateDesignType;
  revoked?: boolean;
  isPreview?: boolean;
  previewBadgeLabel?: string;
  certLanguage?: AppLanguage;
  className?: string;
}

function buildScallopedPolygonPoints(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  points = 24
): string {
  const coords: string[] = [];
  const total = points * 2;
  for (let i = 0; i < total; i++) {
    const angle = (Math.PI * 2 * i) / total - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    coords.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  }
  return coords.join(' ');
}

export function CertificateTemplateMockup({
  studentName,
  courseTitle,
  creatorName,
  issuedAt,
  certificateId,
  lessonCount,
  certificateType = 'course',
  revoked = false,
  isPreview = false,
  previewBadgeLabel = 'Preview Mockup',
  certLanguage,
  className = '',
}: CertificateTemplateMockupProps) {
  const { language } = useI18n();
  if (certificateType === 'project') {
    return (
      <ProjectCertificateMockup
        studentName={studentName}
        courseTitle={courseTitle}
        creatorName={creatorName}
        issuedAt={issuedAt}
        certificateId={certificateId}
        lessonCount={lessonCount}
        revoked={revoked}
        isPreview={isPreview}
        previewBadgeLabel={previewBadgeLabel}
        certLanguage={certLanguage}
        className={className}
      />
    );
  }
  const activeLang: AppLanguage = certLanguage || language;
  const strings = CERTIFICATE_LOCALE_STRINGS[activeLang];
  const isArabic = activeLang === 'ar';

  const rosettePoints = useMemo(() => buildScallopedPolygonPoints(60, 60, 56, 49, 22), []);

  const formattedDate = useMemo(() => {
    const parsed = new Date(issuedAt);
    if (Number.isNaN(parsed.getTime())) return issuedAt;
    return parsed.toLocaleDateString(strings.dateLocale, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  }, [issuedAt, strings.dateLocale]);

  const cleanStudentName = studentName.trim() || 'Student Name';
  const completionLine =
    typeof lessonCount === 'number' && lessonCount > 0
      ? strings.completedWithCount(lessonCount)
      : strings.completedFallback;

  return (
    <article
      dir={isArabic ? 'rtl' : 'ltr'}
      lang={activeLang}
      aria-label={`${strings.heading} - ${cleanStudentName} - ${courseTitle}`}
      className={`relative w-full bg-white text-[#0D2757] rounded-2xl overflow-hidden shadow-[0_20px_54px_-16px_rgba(15,23,42,0.22)] border border-slate-200/90 dark:border-slate-700/80 select-none ${className}`}
    >
      {/* Subtle Paper Sheen */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_35%,rgba(65,119,210,0.045),transparent_70%)]"
      />

      {/* Four Geometric Corner Ribbons (Deep Navy #113066 + Royal Blue #4177D2) */}
      <svg
        viewBox="0 0 120 120"
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 w-10 h-10 sm:w-20 sm:h-20 md:w-24 md:h-24"
      >
        <polygon points="0,0 120,0 0,120" fill="#4177D2" />
        <polygon points="0,0 90,0 0,90" fill="#113066" />
        <polygon points="30,60 60,60 60,30" fill="#2A58A8" opacity="0.35" />
      </svg>

      <svg
        viewBox="0 0 120 120"
        aria-hidden="true"
        className="pointer-events-none absolute top-0 right-0 w-10 h-10 sm:w-20 sm:h-20 md:w-24 md:h-24"
      >
        <polygon points="18,0 120,0 120,102" fill="#113066" />
        <polygon points="44,24 120,100 120,120 44,44" fill="#4177D2" />
      </svg>

      <svg
        viewBox="0 0 120 120"
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 left-0 w-10 h-10 sm:w-20 sm:h-20 md:w-24 md:h-24"
      >
        <polygon points="0,0 68,68 68,94 0,26" fill="#4177D2" />
        <polygon points="0,24 96,120 0,120" fill="#113066" />
      </svg>

      <svg
        viewBox="0 0 120 120"
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 right-0 w-10 h-10 sm:w-20 sm:h-20 md:w-24 md:h-24"
      >
        <polygon points="2,120 120,2 120,120" fill="#4177D2" />
        <polygon points="28,120 120,28 120,120" fill="#113066" />
      </svg>

      {/* Double Inner Frame */}
      <div className="relative m-2 sm:m-5 border-[2px] border-[#113066] rounded-xl p-1 sm:p-1.5">
        <div className="border border-[#4177D2]/30 rounded-lg px-3.5 py-6 sm:px-10 sm:py-11 flex flex-col items-center text-center gap-4 sm:gap-6">
          {/* Preview Watermark Pill if Mockup */}
          {isPreview && (
            <div
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 border border-blue-200 text-[10px] sm:text-[11px] font-semibold text-blue-700 ${
                isArabic ? '' : 'uppercase tracking-wider'
              }`}
            >
              <span>{certLanguage ? strings.previewBadge : previewBadgeLabel}</span>
            </div>
          )}

          {/* Header Typography */}
          <header className="space-y-2 sm:space-y-2.5 max-w-2xl w-full">
            <h2
              style={{
                fontFamily: isArabic
                  ? "'Cairo', sans-serif"
                  : "'Arvo', Georgia, serif",
              }}
              className={`font-bold text-[#0D2757] leading-tight break-words ${
                isArabic
                  ? 'text-2xl sm:text-5xl'
                  : 'text-xl sm:text-4xl lg:text-[42px] tracking-[0.1em] sm:tracking-[0.2em]'
              }`}
            >
              {strings.heading}
            </h2>

            <div className="flex items-center justify-center gap-2 sm:gap-4">
              <span className="h-[2px] w-6 sm:w-16 bg-[#0D2757]/85 rounded-full shrink-0" />
              <span
                style={{
                  fontFamily: isArabic
                    ? "'Cairo', sans-serif"
                    : "'Arvo', Georgia, serif",
                }}
                className={`text-[11px] sm:text-sm font-bold text-[#0D2757] ${
                  isArabic ? '' : 'tracking-[0.12em] sm:tracking-[0.22em]'
                }`}
              >
                {strings.subheading}
              </span>
              <span className="h-[2px] w-6 sm:w-16 bg-[#0D2757]/85 rounded-full shrink-0" />
            </div>
          </header>

          {/* Recipient Block */}
          <div className="w-full max-w-2xl space-y-2 sm:space-y-2.5 py-1">
            <p className="text-xs sm:text-sm font-medium text-slate-600">
              {strings.presentedTo}
            </p>
            <p
              style={{
                fontFamily: isArabic
                  ? "'Cairo', sans-serif"
                  : "'Great Vibes', 'Brush Script MT', cursive",
              }}
              className={`text-[#2E65C8] leading-tight break-words px-1 sm:px-2 ${
                isArabic
                  ? 'text-2xl sm:text-4xl font-bold'
                  : 'text-2xl sm:text-5xl font-normal'
              }`}
            >
              {cleanStudentName}
            </p>
            <div className="mx-auto w-4/5 max-w-md h-[2.5px] rounded-full bg-gradient-to-r from-transparent via-[#4177D2] to-transparent" />
          </div>

          {/* Course Title & Completion Copy */}
          <div className="max-w-xl w-full space-y-1.5 sm:space-y-2">
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              {completionLine}
            </p>
            <h3
              style={{
                fontFamily: isArabic
                  ? "'Cairo', sans-serif"
                  : "'Arvo', Georgia, serif",
              }}
              className="text-sm sm:text-xl font-bold text-[#0D2757] leading-snug break-words"
            >
              {courseTitle || 'Curated Learning Course'}
            </h3>
          </div>

          {/* Footer: Creator Signature · Verified Seal · Completion Date & ID */}
          <footer className="w-full max-w-3xl pt-2 sm:pt-3 grid grid-cols-1 sm:grid-cols-3 items-center gap-5 sm:gap-4">
            {/* Creator Signature */}
            <div className="flex flex-col items-center justify-end space-y-1.5 order-2 sm:order-1 min-w-0">
              <p
                style={{
                  fontFamily: isArabic
                    ? "'Cairo', sans-serif"
                    : "'Great Vibes', cursive",
                }}
                className={`text-[#3B71CC] leading-none truncate max-w-[180px] sm:max-w-[200px] ${
                  isArabic ? 'text-base sm:text-lg font-bold' : 'text-xl sm:text-2xl'
                }`}
              >
                {creatorName || 'SKILLIQ Faculty'}
              </p>
              <div className="w-32 sm:w-40 h-[2px] bg-[#113066]/85 rounded-full" />
              <p className="text-[11px] sm:text-xs font-bold text-[#0D2757] tracking-wide uppercase truncate max-w-[180px] sm:max-w-[200px]">
                {creatorName || 'SKILLIQ Academy'}
              </p>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                {strings.creatorRole}
              </p>
            </div>

            {/* Precision Center Scalloped Rosette Seal (Zero clipped textPath) */}
            <div className="flex flex-col items-center justify-center order-1 sm:order-2">
              <div className="relative w-20 h-20 sm:w-24 sm:h-24 flex items-center justify-center">
                <svg viewBox="0 0 120 120" className="w-20 h-20 sm:w-24 sm:h-24 drop-shadow-md" aria-hidden="true">
                  <polygon points={rosettePoints} fill="#113066" />
                  <circle
                    cx="60"
                    cy="60"
                    r="41"
                    fill="#163C7E"
                    stroke="#5B92EC"
                    strokeWidth="1.5"
                  />
                  <circle
                    cx="60"
                    cy="60"
                    r="35"
                    fill="none"
                    stroke="#93C5FD"
                    strokeDasharray="2 3"
                    strokeWidth="1"
                    opacity="0.7"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-white pointer-events-none">
                  <BadgeCheck className="w-5 h-5 sm:w-6 sm:h-6 text-sky-300 mb-0.5" />
                  <span className="text-[8px] sm:text-[9px] font-extrabold tracking-[0.14em] leading-none">
                    SKILLIQ
                  </span>
                </div>
              </div>
              <span className="mt-1.5 inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#113066] text-white text-[9px] sm:text-[10px] font-bold tracking-wider uppercase shadow-xs">
                {strings.verifiedSealLabel}
              </span>
            </div>

            {/* Date & Certificate ID */}
            <div className="flex flex-col items-center justify-end space-y-1.5 order-3 min-w-0">
              <p
                style={{
                  fontFamily: isArabic
                    ? "'Cairo', sans-serif"
                    : "'Great Vibes', cursive",
                }}
                className={`text-[#3B71CC] leading-none ${
                  isArabic ? 'text-base sm:text-lg font-bold' : 'text-xl sm:text-2xl'
                }`}
              >
                {strings.academyName}
              </p>
              <div className="w-32 sm:w-40 h-[2px] bg-[#113066]/85 rounded-full" />
              <p className="text-[11px] sm:text-xs font-bold text-[#0D2757] tracking-wide uppercase">
                {formattedDate}
              </p>
              <p
                dir="ltr"
                className="text-[10px] sm:text-[11px] font-mono font-semibold text-slate-600 tracking-wide break-all"
              >
                {certificateId}
              </p>
            </div>
          </footer>
        </div>
      </div>

      {/* Revoked Stamp Overlay */}
      {revoked && (
        <div
          aria-label={strings.revokedStamp}
          className="pointer-events-none absolute inset-0 flex items-center justify-center bg-white/40 backdrop-blur-[1px]"
        >
          <div className="-rotate-12 px-8 py-3 rounded-xl border-4 border-red-600 bg-red-50/90 text-red-600 font-display text-2xl sm:text-4xl font-extrabold tracking-widest shadow-lg">
            {strings.revokedStamp}
          </div>
        </div>
      )}
    </article>
  );
}
