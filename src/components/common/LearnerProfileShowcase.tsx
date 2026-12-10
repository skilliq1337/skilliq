import React from 'react';
import {
  Award,
  BookOpen,
  Briefcase,
  ExternalLink,
  Flame,
  Globe,
  GraduationCap,
  Lock,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import { openSafeExternalUrl } from '../../lib/desktopBridge.ts';
import {
  formatPublicHandle,
  sanitizeCareerInfo,
  sanitizeCertificatesInfo,
  sanitizePublicDisplayName,
  sanitizeSafeUrl,
  sanitizeSchoolInfo,
  sanitizeSocialLinks,
} from '../../shared/publicProfile.ts';
import {
  SOCIAL_PLATFORM_META,
  SocialPlatformIcon,
  WebsiteLinkIcon,
} from './SocialPlatformIcons.tsx';
import type {
  UserCareerInfo,
  UserCertificatesInfo,
  UserRole,
  UserSchoolInfo,
  UserSocialLinks,
} from '../../shared/types.ts';

export interface LearnerProfileShowcaseProps {
  uid?: string;
  fullName?: string;
  username?: string;
  role?: UserRole;
  avatarUrl?: string;
  bannerUrl?: string;
  bio?: string;
  description?: string;
  joinedAt?: string;
  schoolInfo?: UserSchoolInfo;
  careerInfo?: UserCareerInfo;
  certificatesInfo?: UserCertificatesInfo;
  certificateTitles?: string[];
  certificatesCount?: number;
  socialLinks?: UserSocialLinks;
  // Optional privacy visibility gates (used in Peer Inspect)
  visibility?: {
    showBioAndCareer?: boolean;
    showSchoolInfo?: boolean;
    showCertificates?: boolean;
    showSocialLinks?: boolean;
    showLearningProgress?: boolean;
    showCurrentlyLearning?: boolean;
  };
  // Optional Peer / Student progress block
  progressSummary?: {
    level?: number;
    totalXp?: number;
    streakDays?: number;
    overallProgressPercent?: number;
    currentCourseTitle?: string;
    currentLessonTitle?: string;
  };
  headerAction?: React.ReactNode;
  headerSummaryAside?: React.ReactNode;
  onCloseModal?: () => void;
  showEmptySections?: boolean;
  compactColumns?: boolean;
}

export function LearnerProfileShowcase({
  uid,
  fullName,
  username,
  role,
  avatarUrl,
  bannerUrl,
  bio,
  description,
  joinedAt,
  schoolInfo,
  careerInfo,
  certificatesInfo,
  certificateTitles,
  certificatesCount,
  socialLinks,
  visibility,
  progressSummary,
  headerAction,
  headerSummaryAside,
  onCloseModal,
  showEmptySections = false,
  compactColumns = false,
}: LearnerProfileShowcaseProps) {
  const { t } = useI18n();

  const safeName = sanitizePublicDisplayName(fullName);
  const publicHandle = formatPublicHandle(username, safeName, uid);
  const safeAvatar = sanitizeSafeUrl(avatarUrl, { allowDataImage: true, maxLength: 118000 });
  const safeBanner = sanitizeSafeUrl(bannerUrl, { allowDataImage: true, maxLength: 178000 });
  const safeSocials = sanitizeSocialLinks(socialLinks);
  const cleanSchool = sanitizeSchoolInfo(schoolInfo);
  const cleanCareer = sanitizeCareerInfo(careerInfo);
  const cleanCerts = sanitizeCertificatesInfo(certificatesInfo);

  const canShowBioCareer = visibility?.showBioAndCareer ?? true;
  const canShowSchool = visibility?.showSchoolInfo ?? true;
  const canShowCerts = visibility?.showCertificates ?? true;
  const canShowSocial = visibility?.showSocialLinks ?? true;
  const canShowProgress = visibility?.showLearningProgress ?? true;
  const canShowCurrent = visibility?.showCurrentlyLearning ?? true;

  const hasSchool = Boolean(cleanSchool);
  const hasCareer = Boolean(cleanCareer);
  const hasCerts =
    Boolean(cleanCerts) ||
    Boolean(certificateTitles && certificateTitles.length > 0) ||
    typeof certificatesCount === 'number';

  const hasSocialLinks =
    Boolean(safeSocials?.website) ||
    Boolean(safeSocials?.websites && safeSocials.websites.length > 0) ||
    SOCIAL_PLATFORM_META.some((p) => Boolean(safeSocials?.[p.key]));

  const cleanDescription = (description || '').trim();
  const cleanBio = (bio || '').trim();

  const renderSchoolColumn = (hasSchool || showEmptySections || !canShowSchool) && (
    <div className="rounded-xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 p-4 space-y-2.5">
      <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100">
        <GraduationCap className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
        <h3 className="font-display text-xs sm:text-sm font-semibold">
          {t.settingsExt.schoolHeading}
        </h3>
      </div>

      {!canShowSchool ? (
        <p className="text-xs text-slate-400 inline-flex items-center gap-1.5">
          <Lock className="w-3.5 h-3.5 shrink-0" />
          <span>{t.community.hiddenByLearner}</span>
        </p>
      ) : cleanSchool ? (
        <div className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300">
          {(cleanSchool.institution || cleanSchool.fieldOfStudy || cleanSchool.degreeLevel) && (
            <div className="space-y-0.5">
              {cleanSchool.institution && (
                <p className="font-semibold text-slate-900 dark:text-slate-100 break-words">
                  {cleanSchool.institution}
                </p>
              )}
              {(cleanSchool.degreeLevel || cleanSchool.fieldOfStudy || cleanSchool.graduationYear) && (
                <p className="text-slate-500 dark:text-slate-400 break-words">
                  {[
                    cleanSchool.degreeLevel,
                    cleanSchool.fieldOfStudy,
                    cleanSchool.graduationYear,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              )}
            </div>
          )}

          {cleanSchool.entries?.map((entry) => (
            <div
              key={entry.id}
              className="pt-2 border-t border-slate-200/70 dark:border-slate-700/60 space-y-0.5"
            >
              <p className="font-semibold text-slate-900 dark:text-slate-100 break-words">
                {entry.institution}
              </p>
              {(entry.degreeLevel || entry.fieldOfStudy || entry.graduationYear) && (
                <p className="text-slate-500 dark:text-slate-400 break-words">
                  {[entry.degreeLevel, entry.fieldOfStudy, entry.graduationYear]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-slate-400">—</p>
      )}
    </div>
  );

  const renderCareerColumn = (hasCareer || showEmptySections || !canShowBioCareer) && (
    <div className="rounded-xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 p-4 space-y-2.5">
      <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100">
        <Briefcase className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
        <h3 className="font-display text-xs sm:text-sm font-semibold">
          {t.settingsExt.careerHeading}
        </h3>
      </div>

      {!canShowBioCareer ? (
        <p className="text-xs text-slate-400 inline-flex items-center gap-1.5">
          <Lock className="w-3.5 h-3.5 shrink-0" />
          <span>{t.community.hiddenByLearner}</span>
        </p>
      ) : cleanCareer ? (
        <div className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300">
          {(cleanCareer.jobTitle ||
            cleanCareer.company ||
            cleanCareer.careerGoal ||
            cleanCareer.skills) && (
            <div className="space-y-1">
              {(cleanCareer.jobTitle || cleanCareer.company) && (
                <p className="font-semibold text-slate-900 dark:text-slate-100 break-words">
                  {[cleanCareer.jobTitle, cleanCareer.company].filter(Boolean).join(' @ ')}
                  {cleanCareer.yearsExperience ? ` (${cleanCareer.yearsExperience})` : ''}
                </p>
              )}
              {cleanCareer.careerGoal && (
                <p className="text-slate-600 dark:text-slate-300 break-words">
                  {cleanCareer.careerGoal}
                </p>
              )}
              {cleanCareer.skills && (
                <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 break-words">
                  {cleanCareer.skills}
                </p>
              )}
            </div>
          )}

          {cleanCareer.entries?.map((entry) => (
            <div
              key={entry.id}
              className="pt-2 border-t border-slate-200/70 dark:border-slate-700/60 space-y-0.5"
            >
              <p className="font-semibold text-slate-900 dark:text-slate-100 break-words">
                {[entry.jobTitle, entry.company].filter(Boolean).join(' @ ')}
                {entry.yearsExperience ? ` (${entry.yearsExperience})` : ''}
              </p>
              {entry.summary && (
                <p className="text-slate-500 dark:text-slate-400 break-words">{entry.summary}</p>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-slate-400">—</p>
      )}
    </div>
  );

  const renderCertsColumn = (hasCerts || showEmptySections || !canShowCerts) && (
    <div className="rounded-xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 p-4 space-y-2.5">
      <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100">
        <Award className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
        <h3 className="font-display text-xs sm:text-sm font-semibold">
          {t.settingsExt.certificatesHeading}
        </h3>
      </div>

      {!canShowCerts ? (
        <p className="text-xs text-slate-400 inline-flex items-center gap-1.5">
          <Lock className="w-3.5 h-3.5 shrink-0" />
          <span>{t.community.hiddenByLearner}</span>
        </p>
      ) : cleanCerts ||
        (certificateTitles && certificateTitles.length > 0) ||
        typeof certificatesCount === 'number' ? (
        <div className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300">
          {typeof certificatesCount === 'number' && (
            <p className="font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
              {certificatesCount} {t.certificates.earnedCountLabel}
            </p>
          )}
          {cleanCerts?.headline && (
            <p className="font-semibold text-slate-900 dark:text-slate-100 break-words">
              {cleanCerts.headline}
            </p>
          )}
          {cleanCerts?.showcaseNote && (
            <p className="text-slate-600 dark:text-slate-300 break-words">
              {cleanCerts.showcaseNote}
            </p>
          )}
          {certificateTitles && certificateTitles.length > 0 && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 break-words">
              {certificateTitles.join(' · ')}
            </p>
          )}
          {cleanCerts?.externalCertificates && (
            <p className="whitespace-pre-wrap text-[11px] text-slate-500 dark:text-slate-400 break-words">
              {cleanCerts.externalCertificates}
            </p>
          )}
          {cleanCerts?.entries?.map((entry) => (
            <div
              key={entry.id}
              className="pt-2 border-t border-slate-200/70 dark:border-slate-700/60 flex items-start justify-between gap-2"
            >
              <div className="min-w-0">
                <p className="font-semibold text-slate-900 dark:text-slate-100 break-words">
                  {entry.title}
                </p>
                {(entry.issuer || entry.issuedYear) && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 break-words">
                    {[entry.issuer, entry.issuedYear].filter(Boolean).join(' · ')}
                  </p>
                )}
              </div>
              {entry.credentialUrl && (
                <button
                  type="button"
                  onClick={() => void openSafeExternalUrl(entry.credentialUrl!)}
                  aria-label={entry.title}
                  className="p-1.5 rounded-lg text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/60 shrink-0 transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-slate-400">—</p>
      )}
    </div>
  );

  const visibleColumnsCount =
    (renderSchoolColumn ? 1 : 0) + (renderCareerColumn ? 1 : 0) + (renderCertsColumn ? 1 : 0);

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
      {/* Cover Banner */}
      <div className="relative h-28 sm:h-36 lg:h-40 bg-gradient-to-r from-blue-600 via-indigo-600 to-sky-500">
        {safeBanner && (
          <img
            src={safeBanner}
            alt={`${safeName} banner`}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-slate-950/35 via-slate-950/10 to-transparent pointer-events-none"
        />
        {onCloseModal && (
          <button
            type="button"
            onClick={onCloseModal}
            aria-label={t.common.close}
            className="absolute top-3 end-3 w-9 h-9 rounded-full bg-slate-950/65 text-white inline-flex items-center justify-center hover:bg-slate-950 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Identity Header Row (Zero Emails Exposed) */}
      <div className="px-4 sm:px-6 pt-3 pb-5 relative flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="flex flex-col sm:flex-row sm:items-end gap-3.5 sm:gap-4 min-w-0">
          <div className="-mt-11 sm:-mt-14 relative z-10 w-18 h-18 sm:w-20 sm:h-20 lg:w-24 lg:h-24 rounded-2xl ring-4 ring-white dark:ring-slate-900 bg-slate-200 dark:bg-slate-800 flex items-center justify-center text-2xl font-bold text-slate-700 dark:text-slate-200 overflow-hidden shadow-md shrink-0">
            {safeAvatar ? (
              <img
                src={safeAvatar}
                alt={safeName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <span>{safeName.charAt(0).toUpperCase()}</span>
            )}
          </div>

          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <h2 className="font-display text-lg sm:text-xl lg:text-2xl font-bold text-slate-900 dark:text-white tracking-tight break-words">
                {safeName}
              </h2>
              <span className="font-mono text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                {publicHandle}
              </span>
              {role === 'admin' && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{t.community.adminResponderLabel}</span>
                </span>
              )}
            </div>

            {canShowBioCareer && cleanBio && (
              <p className="text-xs sm:text-sm font-medium text-blue-600 dark:text-blue-400 break-words">
                {cleanBio}
              </p>
            )}

            {joinedAt && (
              <p className="text-[11px] sm:text-xs font-mono text-slate-500 dark:text-slate-400">
                {t.gamification.joinedLabel} {new Date(joinedAt).toLocaleDateString()}
              </p>
            )}
          </div>
        </div>

        {(headerAction || headerSummaryAside) && (
          <div className="flex flex-wrap items-center gap-3 md:justify-end shrink-0">
            {headerSummaryAside}
            {headerAction}
          </div>
        )}
      </div>

      {/* Detailed About Me Section */}
      {canShowBioCareer && cleanDescription && (
        <div className="px-4 sm:px-6 py-4 border-t border-slate-100 dark:border-slate-800/80 space-y-1.5">
          <h3 className="font-display text-xs font-semibold text-slate-500 dark:text-slate-400">
            {t.settingsExt.descriptionLabel}
          </h3>
          <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-wrap break-words max-w-4xl">
            {cleanDescription}
          </p>
        </div>
      )}

      {/* Optional Peer Progress & Currently Learning Bar */}
      {progressSummary && (
        <div className="px-4 sm:px-6 py-4 border-t border-slate-100 dark:border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
          <div className="rounded-xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-2">
            {canShowProgress ? (
              <>
                <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                  <span className="font-semibold text-blue-600 dark:text-blue-400">
                    {t.common.level} {progressSummary.level ?? 1} · {progressSummary.totalXp ?? 0}{' '}
                    {t.common.xp}
                  </span>
                  <span className="text-amber-600 dark:text-amber-400 inline-flex items-center gap-1">
                    <Flame className="w-3.5 h-3.5" />
                    <span>{progressSummary.streakDays ?? 0}d</span>
                  </span>
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    <span>{t.community.overallProgressLabel}</span>
                    <span>{progressSummary.overallProgressPercent ?? 0}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                    <div
                      className="h-full bg-blue-600 transition-all"
                      style={{
                        width: `${Math.min(100, progressSummary.overallProgressPercent ?? 0)}%`,
                      }}
                    />
                  </div>
                </div>
              </>
            ) : (
              <p className="text-xs text-slate-400 inline-flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5" />
                <span>
                  {t.community.overallProgressLabel}: {t.community.hiddenByLearner}
                </span>
              </p>
            )}
          </div>

          <div className="rounded-xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-1.5">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {t.community.learningNowLabel}
            </p>
            {canShowCurrent ? (
              progressSummary.currentCourseTitle ? (
                <div className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-200">
                  <BookOpen className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="font-semibold break-words">
                      {progressSummary.currentCourseTitle}
                    </p>
                    {progressSummary.currentLessonTitle && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 break-words">
                        {progressSummary.currentLessonTitle}
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-400">—</p>
              )
            ) : (
              <p className="text-xs text-slate-400 inline-flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5" />
                <span>{t.community.hiddenByLearner}</span>
              </p>
            )}
          </div>
        </div>
      )}

      {/* Structured Background & Credentials Grid */}
      {visibleColumnsCount > 0 && (
        <div
          className={`px-4 sm:px-6 py-4 border-t border-slate-100 dark:border-slate-800/80 grid grid-cols-1 gap-3.5 sm:gap-4 ${
            compactColumns
              ? visibleColumnsCount >= 2
                ? 'md:grid-cols-2'
                : 'md:grid-cols-1'
              : visibleColumnsCount === 1
              ? 'md:grid-cols-1'
              : visibleColumnsCount === 2
              ? 'md:grid-cols-2'
              : 'md:grid-cols-2 xl:grid-cols-3'
          }`}
        >
          {renderSchoolColumn}
          {renderCareerColumn}
          {renderCertsColumn}
        </div>
      )}

      {/* Modern Social Media & Portfolio Links Dock */}
      {(canShowSocial && hasSocialLinks) || !canShowSocial || showEmptySections ? (
        <div className="px-4 sm:px-6 py-4 border-t border-slate-100 dark:border-slate-800/80 space-y-2.5 bg-slate-50/40 dark:bg-slate-900/60">
          <h3 className="font-display text-xs font-semibold text-slate-500 dark:text-slate-400">
            {t.settingsExt.socialHeading}
          </h3>

          {!canShowSocial ? (
            <p className="text-xs text-slate-400 inline-flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5" />
              <span>{t.community.hiddenByLearner}</span>
            </p>
          ) : hasSocialLinks ? (
            <div className="flex flex-wrap gap-2">
              {SOCIAL_PLATFORM_META.map((platform) => {
                const url = safeSocials?.[platform.key] as string | undefined;
                if (!url) return null;
                return (
                  <button
                    key={platform.key}
                    type="button"
                    onClick={() => void openSafeExternalUrl(url)}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 hover:border-blue-500/60 hover:bg-blue-50/40 dark:hover:bg-blue-950/30 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 transition-all duration-150 whitespace-nowrap"
                  >
                    <span
                      className={`w-6 h-6 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0 ${platform.accentClass}`}
                    >
                      <SocialPlatformIcon platform={platform.key} className="w-3.5 h-3.5" />
                    </span>
                    <span>{platform.label}</span>
                    <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" />
                  </button>
                );
              })}

              {safeSocials?.website && (
                <button
                  type="button"
                  onClick={() => void openSafeExternalUrl(safeSocials.website!)}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 hover:border-blue-500/60 hover:bg-blue-50/40 dark:hover:bg-blue-950/30 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 transition-all duration-150 whitespace-nowrap"
                >
                  <span className="w-6 h-6 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0 text-blue-600 dark:text-blue-400">
                    <Globe className="w-3.5 h-3.5" />
                  </span>
                  <span>{t.settingsExt.websiteLabel}</span>
                  <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" />
                </button>
              )}

              {safeSocials?.websites?.map((site) => (
                <button
                  key={site.id}
                  type="button"
                  onClick={() => void openSafeExternalUrl(site.url)}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 hover:border-blue-500/60 hover:bg-blue-50/40 dark:hover:bg-blue-950/30 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 transition-all duration-150 whitespace-nowrap"
                >
                  <span className="w-6 h-6 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0 text-blue-600 dark:text-blue-400">
                    <WebsiteLinkIcon icon={site.icon} className="w-3.5 h-3.5" />
                  </span>
                  <span>{site.label}</span>
                  <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" />
                </button>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-400">—</p>
          )}
        </div>
      ) : null}
    </div>
  );
}
