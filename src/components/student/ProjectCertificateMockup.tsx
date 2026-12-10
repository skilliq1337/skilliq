import React, { useMemo } from 'react';
import { useI18n } from '../../i18n/index.tsx';
import { CERTIFICATE_LOCALE_STRINGS } from '../../shared/certificateLocales.ts';
import type { AppLanguage } from '../../shared/types.ts';

interface ProjectCertificateMockupProps {
  studentName: string;
  courseTitle: string;
  creatorName: string;
  issuedAt: string;
  certificateId: string;
  lessonCount?: number;
  revoked?: boolean;
  isPreview?: boolean;
  previewBadgeLabel?: string;
  certLanguage?: AppLanguage;
  className?: string;
}

export function ProjectCertificateMockup({
  studentName,
  courseTitle,
  creatorName,
  issuedAt,
  certificateId,
  lessonCount,
  revoked = false,
  isPreview = false,
  previewBadgeLabel = 'Preview Mockup',
  certLanguage,
  className = '',
}: ProjectCertificateMockupProps) {
  const { language } = useI18n();
  const activeLang: AppLanguage = certLanguage || language;
  const strings = CERTIFICATE_LOCALE_STRINGS[activeLang];
  const isArabic = activeLang === 'ar';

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
      ? strings.projectCompletedWithCount(lessonCount)
      : strings.projectCompletedFallback;

  return (
    <article
      dir={isArabic ? 'rtl' : 'ltr'}
      lang={activeLang}
      aria-label={`${strings.projectHeading} - ${cleanStudentName} - ${courseTitle}`}
      className={`relative w-full bg-white text-[#212263] rounded-2xl overflow-hidden shadow-[0_22px_58px_-16px_rgba(33,34,99,0.28)] border border-slate-200/90 dark:border-slate-700/80 select-none ${className}`}
    >
      <div className="relative flex flex-col sm:flex-row w-full sm:min-h-[430px] lg:min-h-[500px]">
        {/* Bauhaus Geometric Left Band (2x4 tile composition matching reference design) */}
        <div
          aria-hidden="true"
          className="relative w-full h-36 sm:h-auto sm:w-[34%] shrink-0 overflow-hidden bg-[#212263]"
        >
          {/* Mobile horizontal preview strip vs Desktop full 2x4 edge-to-edge art grid */}
          <svg
            viewBox="0 0 400 800"
            preserveAspectRatio="none"
            shapeRendering="geometricPrecision"
            className={`hidden sm:block w-full h-full ${isArabic ? '-scale-x-100' : ''}`}
          >
            <defs>
              <clipPath id="proj-r1c1">
                <rect x="-1" y="-1" width="202" height="202" />
              </clipPath>
              <clipPath id="proj-r1c2">
                <rect x="200" y="-1" width="201" height="202" />
              </clipPath>
              <clipPath id="proj-r2c1">
                <rect x="-1" y="200" width="202" height="201" />
              </clipPath>
              <clipPath id="proj-r3c1">
                <rect x="-1" y="400" width="202" height="201" />
              </clipPath>
              <clipPath id="proj-r3c2">
                <rect x="200" y="400" width="201" height="201" />
              </clipPath>
              <clipPath id="proj-r4c1">
                <rect x="-1" y="600" width="202" height="201" />
              </clipPath>
              <clipPath id="proj-r4c2">
                <rect x="200" y="600" width="201" height="201" />
              </clipPath>
            </defs>

            {/* R1C1: Lavender base + Mint/White concentric quarter arc + edge teal accent */}
            <g clipPath="url(#proj-r1c1)">
              <rect x="-1" y="-1" width="202" height="202" fill="#7B68B8" />
              <circle cx="0" cy="200" r="198" fill="#50B8B0" />
              <circle cx="0" cy="200" r="130" fill="#FFFFFF" />
              <circle cx="0" cy="148" r="36" fill="#50B8B0" />
            </g>

            {/* R1C2: Orange / Indigo diagonal split + dots + top-right Mint/White concentric arc */}
            <g clipPath="url(#proj-r1c2)">
              <polygon points="199,-1 401,-1 199,201" fill="#F39224" />
              <polygon points="401,-1 401,201 199,201" fill="#212263" />
              <circle cx="400" cy="0" r="134" fill="#FFFFFF" />
              <circle cx="400" cy="0" r="72" fill="#50B8B0" />
              <circle cx="268" cy="70" r="15" fill="#50B8B0" />
              <circle cx="326" cy="136" r="15" fill="#FFFFFF" />
            </g>

            {/* R2C1: White base + Indigo left edge triangle + Orange lower-right triangle */}
            <g clipPath="url(#proj-r2c1)">
              <rect x="-1" y="200" width="202" height="201" fill="#FFFFFF" />
              <polygon points="-1,200 98,302 -1,401" fill="#212263" />
              <polygon points="201,200 201,401 -1,401" fill="#F39224" />
            </g>

            {/* R2C2: Lavender left column + Orange/Mint square + White/Indigo square */}
            <g>
              <rect x="200" y="200" width="101" height="201" fill="#7B68B8" />
              <rect x="300" y="200" width="101" height="101" fill="#F39224" />
              <rect x="330" y="230" width="40" height="40" fill="#50B8B0" />
              <rect x="300" y="300" width="101" height="101" fill="#FFFFFF" />
              <rect x="330" y="330" width="40" height="40" fill="#212263" />
            </g>

            {/* R3C1: White / Indigo diagonal split + Orange pedestal + Mint/Indigo donut */}
            <g clipPath="url(#proj-r3c1)">
              <rect x="-1" y="400" width="202" height="201" fill="#FFFFFF" />
              <polygon points="201,400 201,601 -1,601" fill="#212263" />
              <rect x="38" y="514" width="124" height="87" rx="14" fill="#F39224" />
              <circle cx="100" cy="492" r="46" fill="#50B8B0" />
              <circle cx="100" cy="492" r="21" fill="#212263" />
            </g>

            {/* R3C2: Indigo base + Mint top-right quarter-circle + Orange bottom-left quarter-circle */}
            <g clipPath="url(#proj-r3c2)">
              <rect x="200" y="400" width="201" height="201" fill="#212263" />
              <circle cx="400" cy="400" r="94" fill="#50B8B0" />
              <circle cx="200" cy="600" r="94" fill="#F39224" />
            </g>

            {/* R4C1: Lavender top-left corner + Indigo diagonal band + Orange bottom-right quarter-circle */}
            <g clipPath="url(#proj-r4c1)">
              <rect x="-1" y="600" width="202" height="201" fill="#212263" />
              <polygon points="-1,600 132,600 -1,732" fill="#7B68B8" />
              <circle cx="200" cy="800" r="94" fill="#F39224" />
            </g>

            {/* R4C2: White bottom-right backdrop + nested Lavender & Mint quarter-circles */}
            <g clipPath="url(#proj-r4c2)">
              <rect x="200" y="600" width="201" height="201" fill="#FFFFFF" />
              <circle cx="200" cy="600" r="200" fill="#7B68B8" />
              <circle cx="200" cy="600" r="94" fill="#50B8B0" />
            </g>
          </svg>

          {/* Mobile compact geometric banner */}
          <svg
            viewBox="0 0 600 180"
            preserveAspectRatio="xMidYMid slice"
            className={`block sm:hidden w-full h-full ${isArabic ? '-scale-x-100' : ''}`}
          >
            <rect x="0" y="0" width="600" height="180" fill="#212263" />
            <rect x="0" y="0" width="150" height="180" fill="#7B68B8" />
            <circle cx="0" cy="180" r="145" fill="#50B8B0" />
            <circle cx="0" cy="180" r="92" fill="#FFFFFF" />
            <polygon points="150,0 320,0 150,180" fill="#F39224" />
            <circle cx="210" cy="52" r="12" fill="#50B8B0" />
            <circle cx="268" cy="126" r="12" fill="#FFFFFF" />
            <rect x="320" y="0" width="90" height="180" fill="#7B68B8" />
            <rect x="410" y="0" width="90" height="90" fill="#F39224" />
            <rect x="437" y="27" width="36" height="36" fill="#50B8B0" />
            <rect x="410" y="90" width="90" height="90" fill="#FFFFFF" />
            <rect x="437" y="117" width="36" height="36" fill="#212263" />
            <rect x="500" y="0" width="100" height="180" fill="#FFFFFF" />
            <circle cx="600" cy="0" r="110" fill="#50B8B0" />
            <circle cx="600" cy="0" r="58" fill="#F39224" />
            <circle cx="500" cy="180" r="64" fill="#7B68B8" />
          </svg>
        </div>

        {/* Certificate Content Surface */}
        <div className="relative flex-1 bg-white px-5 py-7 sm:px-9 sm:py-9 lg:px-12 lg:py-11 flex flex-col justify-between gap-6">
          {/* Top-end Mint + Orange quarter circle decoration (top-right in LTR, top-left in RTL) */}
          <svg
            viewBox="0 0 220 220"
            aria-hidden="true"
            className="hidden sm:block pointer-events-none absolute top-0 end-0 w-24 h-24 md:w-32 md:h-32 lg:w-36 lg:h-36"
          >
            <circle cx={isArabic ? 0 : 220} cy="0" r="206" fill="#50B8B0" />
            <circle cx={isArabic ? 0 : 220} cy="0" r="110" fill="#F39224" />
          </svg>

          {/* Header Block */}
          <header className="relative z-10 pe-2 sm:pe-24 lg:pe-28 space-y-2.5 text-start">
            {isPreview && (
              <span
                style={{
                  fontFamily: isArabic ? "'Cairo', sans-serif" : "'DM Sans', sans-serif",
                }}
                className={`inline-block text-[10px] font-bold text-[#7B68B8] ${
                  isArabic ? '' : 'uppercase tracking-[0.22em]'
                }`}
              >
                {certLanguage ? strings.previewBadge : previewBadgeLabel}
              </span>
            )}
            <p
              style={{
                fontFamily: isArabic ? "'Cairo', sans-serif" : "'DM Sans', sans-serif",
              }}
              className={`text-xs sm:text-sm font-bold text-[#F39224] ${
                isArabic ? '' : 'tracking-[0.28em] uppercase'
              }`}
            >
              {strings.projectEyebrow}
            </p>
            <h2
              style={{
                fontFamily: isArabic ? "'Cairo', sans-serif" : "'Plus Jakarta Sans', 'DM Sans', sans-serif",
              }}
              className={`font-extrabold text-[#212263] ${
                isArabic
                  ? 'text-3xl sm:text-4xl lg:text-[44px] leading-tight'
                  : 'text-2xl sm:text-4xl lg:text-[42px] leading-none tracking-[0.12em]'
              }`}
            >
              {strings.projectHeading}
            </h2>
            <p
              style={{
                fontFamily: isArabic ? "'Cairo', sans-serif" : "'DM Sans', sans-serif",
              }}
              className={`text-xs sm:text-base font-medium text-[#212263]/85 ${
                isArabic ? 'font-semibold' : 'tracking-[0.26em] uppercase'
              }`}
            >
              {strings.projectSubheading}
            </p>
          </header>

          {/* Recipient & Project Details Block */}
          <div className="relative z-10 space-y-3 sm:space-y-4 my-auto py-1 text-start">
            <p
              className={`text-[10px] sm:text-xs font-semibold text-[#212263]/80 ${
                isArabic ? '' : 'tracking-[0.2em] uppercase'
              }`}
            >
              {strings.projectPresentedTo}
            </p>

            <div>
              <p
                style={{
                  fontFamily: isArabic
                    ? "'Cairo', sans-serif"
                    : "'Plus Jakarta Sans', 'DM Sans', sans-serif",
                }}
                className="text-2xl sm:text-4xl lg:text-[42px] font-bold text-[#F39224] leading-tight break-words"
              >
                <bdi>{cleanStudentName}</bdi>
              </p>
              {/* Signature Dotted Rule matching reference design */}
              <div
                aria-hidden="true"
                className="mt-2 w-full max-w-lg border-b-[3px] border-dotted border-[#212263]"
              />
            </div>

            <div className="space-y-1.5 max-w-xl pt-1">
              <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
                {completionLine}
              </p>
              <h3
                style={{
                  fontFamily: isArabic
                    ? "'Cairo', sans-serif"
                    : "'Plus Jakarta Sans', 'DM Sans', sans-serif",
                }}
                className="text-sm sm:text-lg font-bold text-[#212263] leading-snug break-words"
              >
                <bdi>{courseTitle || 'Curated Practice Project'}</bdi>
              </h3>
            </div>
          </div>

          {/* Two-Column Clean Footer: Date · Creator Signature */}
          <footer className="relative z-10 pt-2 grid grid-cols-1 sm:grid-cols-2 gap-5 sm:gap-10 max-w-xl">
            {/* Date & Verification ID */}
            <div className="flex flex-col justify-end min-w-0">
              <div className="flex items-baseline justify-between gap-2 pb-1.5">
                <span className="text-xs sm:text-sm font-bold text-[#212263]">
                  {formattedDate}
                </span>
                <span
                  dir="ltr"
                  className="text-[10px] font-mono font-semibold text-slate-400 truncate"
                >
                  {certificateId}
                </span>
              </div>
              <div className="h-[1.5px] w-full bg-[#212263]/70" />
              <p
                className={`mt-1.5 text-[10px] sm:text-[11px] font-extrabold text-[#212263] ${
                  isArabic ? '' : 'tracking-[0.14em] uppercase'
                }`}
              >
                {strings.dateColumnLabel}
              </p>
            </div>

            {/* Creator Signature */}
            <div className="flex flex-col justify-end min-w-0">
              <div className="flex items-baseline justify-between gap-2 pb-1.5">
                <span
                  style={{
                    fontFamily: isArabic ? "'Cairo', sans-serif" : "'Great Vibes', cursive",
                  }}
                  className={`text-[#7B68B8] leading-none truncate ${
                    isArabic ? 'text-sm font-bold' : 'text-xl sm:text-2xl'
                  }`}
                >
                  <bdi>{creatorName || 'SKILLIQ Mentor'}</bdi>
                </span>
                <span className="text-[10px] font-semibold text-slate-400 truncate">
                  {isArabic ? strings.creatorRole : creatorName || 'SKILLIQ'}
                </span>
              </div>
              <div className="h-[1.5px] w-full bg-[#212263]/70" />
              <p
                className={`mt-1.5 text-[10px] sm:text-[11px] font-extrabold text-[#212263] ${
                  isArabic ? '' : 'tracking-[0.14em] uppercase'
                }`}
              >
                {strings.creatorSignatureLabel}
              </p>
            </div>
          </footer>
        </div>
      </div>

      {/* Revoked Stamp Overlay */}
      {revoked && (
        <div
          aria-label={strings.revokedStamp}
          className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-white/45 backdrop-blur-[1px]"
        >
          <div className="-rotate-12 px-8 py-3 rounded-xl border-4 border-red-600 bg-red-50/90 text-red-600 font-display text-2xl sm:text-4xl font-extrabold tracking-widest shadow-lg">
            {strings.revokedStamp}
          </div>
        </div>
      )}
    </article>
  );
}
