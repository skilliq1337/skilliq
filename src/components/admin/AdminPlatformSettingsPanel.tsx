import React from 'react';
import { ChevronDown, Laptop, Save, Settings, ShieldCheck, Sliders } from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import { APP_VERSION } from '../../lib/desktopBridge.ts';
import type { PlatformSettings } from '../../shared/types.ts';

export interface AdminPlatformSettingsPanelProps {
  settingsDraft: PlatformSettings;
  setSettingsDraft: React.Dispatch<React.SetStateAction<PlatformSettings>>;
  busy: boolean;
  onSaveSettings: () => Promise<void>;
}

interface ToggleRowProps {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

function ToggleRow({ label, hint, checked, onChange }: ToggleRowProps) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <div className="space-y-0.5 min-w-0 flex-1">
        <span className="block text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-100 leading-snug">
          {label}
        </span>
        {hint && <span className="block text-xs text-slate-500 leading-relaxed">{hint}</span>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500/40 ${
          checked
            ? 'bg-blue-600 border-blue-600'
            : 'bg-slate-200 dark:bg-slate-700 border-slate-300 dark:border-slate-600'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
            checked ? 'translate-x-5 rtl:-translate-x-5' : 'translate-x-1 rtl:-translate-x-1'
          }`}
        />
      </button>
    </div>
  );
}

export function AdminPlatformSettingsPanel({
  settingsDraft,
  setSettingsDraft,
  busy,
  onSaveSettings,
}: AdminPlatformSettingsPanelProps) {
  const { t } = useI18n();

  return (
    <div className="w-full space-y-5">
      {/* Responsive Header Bar with immediate Save CTA */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display font-bold text-base flex items-center gap-2">
            <Settings className="w-4 h-4 text-blue-600 shrink-0" />
            <span>{t.admin.tabSettings}</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {t.admin.settingsLearningSection} · {t.admin.settingsGovernanceSection}
          </p>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() => void onSaveSettings()}
          className="w-full sm:w-auto h-10 px-5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 shrink-0"
        >
          <Save className="w-4 h-4" />
          <span>{t.admin.saveSettings}</span>
        </button>
      </div>

      {/* 2-Column Balanced Responsive Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5 items-stretch">
        {/* Learning & XP Economy */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-6 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div className="flex items-center gap-2 font-display font-bold text-sm">
              <Sliders className="w-4 h-4 text-blue-600 shrink-0" />
              <span>{t.admin.settingsLearningSection}</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
              <div className="flex flex-col justify-between gap-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 leading-snug">
                  {t.admin.requiredWatchPercent}
                </label>
                <input
                  type="number"
                  min={10}
                  max={100}
                  value={settingsDraft.requiredWatchPercent}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      requiredWatchPercent: Number(e.target.value),
                    })
                  }
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono tabular-nums"
                />
              </div>

              <div className="flex flex-col justify-between gap-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 leading-snug">
                  {t.admin.xpPerLesson}
                </label>
                <input
                  type="number"
                  min={10}
                  max={500}
                  value={settingsDraft.xpPerLesson}
                  onChange={(e) =>
                    setSettingsDraft({ ...settingsDraft, xpPerLesson: Number(e.target.value) })
                  }
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono tabular-nums"
                />
              </div>

              <div className="flex flex-col justify-between gap-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 leading-snug">
                  {t.admin.xpPerCourse}
                </label>
                <input
                  type="number"
                  min={50}
                  max={2000}
                  value={settingsDraft.xpPerCourse}
                  onChange={(e) =>
                    setSettingsDraft({ ...settingsDraft, xpPerCourse: Number(e.target.value) })
                  }
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono tabular-nums"
                />
              </div>

              <div className="flex flex-col justify-between gap-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 leading-snug">
                  {t.admin.xpStreakBonus}
                </label>
                <input
                  type="number"
                  min={5}
                  max={500}
                  value={settingsDraft.xpStreakBonus}
                  onChange={(e) =>
                    setSettingsDraft({ ...settingsDraft, xpStreakBonus: Number(e.target.value) })
                  }
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono tabular-nums"
                />
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
            <ToggleRow
              label={t.admin.strictSequentialLabel}
              checked={settingsDraft.strictSequentialUnlock ?? true}
              onChange={(next) =>
                setSettingsDraft({ ...settingsDraft, strictSequentialUnlock: next })
              }
            />
            <ToggleRow
              label={t.admin.enableProjectsCertsLabel}
              checked={settingsDraft.enableProjectsCertificates ?? true}
              onChange={(next) =>
                setSettingsDraft({ ...settingsDraft, enableProjectsCertificates: next })
              }
            />
          </div>
        </div>

        {/* Partner Governance & Access */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-6 flex flex-col gap-4">
          <div className="flex items-center gap-2 font-display font-bold text-sm">
            <ShieldCheck className="w-4 h-4 text-amber-500 shrink-0" />
            <span>{t.admin.settingsGovernanceSection}</span>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            <ToggleRow
              label={t.admin.requirePartnerApprovalLabel}
              hint={t.admin.requirePartnerApprovalHint}
              checked={settingsDraft.requireAdminApprovalForPartners ?? true}
              onChange={(next) =>
                setSettingsDraft({
                  ...settingsDraft,
                  requireAdminApprovalForPartners: next,
                })
              }
            />
            <ToggleRow
              label={t.admin.allowRegistrationsLabel}
              checked={settingsDraft.allowNewRegistrations ?? true}
              onChange={(next) =>
                setSettingsDraft({ ...settingsDraft, allowNewRegistrations: next })
              }
            />
            <ToggleRow
              label={t.admin.publicCatalogPreviewLabel}
              checked={settingsDraft.allowPublicCatalogPreview ?? true}
              onChange={(next) =>
                setSettingsDraft({ ...settingsDraft, allowPublicCatalogPreview: next })
              }
            />
          </div>
        </div>

        {/* Cross-Platform & Player Controls */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-6 space-y-4">
          <div className="flex items-center gap-2 font-display font-bold text-sm">
            <Laptop className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{t.admin.settingsCrossPlatformSection}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
            <div className="flex flex-col justify-between gap-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 leading-snug">
                {t.admin.maxPlaybackSpeedLabel}
              </label>
              <div className="relative">
                <select
                  value={settingsDraft.maxPlaybackSpeed ?? 1}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      maxPlaybackSpeed: Number(e.target.value),
                    })
                  }
                  className="w-full h-10 ps-3 pe-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono appearance-none cursor-pointer"
                >
                  <option value={1}>1x (Normal Lock)</option>
                  <option value={1.25}>1.25x</option>
                  <option value={1.5}>1.5x</option>
                  <option value={2}>2x</option>
                </select>
                <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute end-3 top-1/2 -translate-y-1/2" />
              </div>
            </div>

            <div className="flex flex-col justify-between gap-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 leading-snug">
                {t.admin.minDesktopVersionLabel}
              </label>
              <input
                type="text"
                value={settingsDraft.minAppVersionDesktop || ''}
                onChange={(e) =>
                  setSettingsDraft({
                    ...settingsDraft,
                    minAppVersionDesktop: e.target.value,
                  })
                }
                placeholder={APP_VERSION}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono tabular-nums"
              />
            </div>
          </div>
        </div>

        {/* Platform Features, Global Banner & Maintenance */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-6 space-y-4">
          <div className="flex items-center gap-2 font-display font-bold text-sm">
            <Settings className="w-4 h-4 text-indigo-600 shrink-0" />
            <span>{t.admin.settingsCommunitySection}</span>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            <ToggleRow
              label={t.admin.enableCommunityChatLabel}
              checked={settingsDraft.enableCommunityChat ?? true}
              onChange={(next) =>
                setSettingsDraft({ ...settingsDraft, enableCommunityChat: next })
              }
            />
            <ToggleRow
              label={t.admin.enableSupportTicketsLabel}
              checked={settingsDraft.enableSupportTickets ?? true}
              onChange={(next) =>
                setSettingsDraft({ ...settingsDraft, enableSupportTickets: next })
              }
            />
            <ToggleRow
              label={t.admin.maintenanceModeLabel}
              checked={settingsDraft.maintenanceMode ?? false}
              onChange={(next) =>
                setSettingsDraft({ ...settingsDraft, maintenanceMode: next })
              }
            />
          </div>

          <div className="space-y-3 pt-1">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.admin.featuredAnnouncementLabel}
              </label>
              <input
                type="text"
                maxLength={240}
                value={settingsDraft.featuredAnnouncement || ''}
                onChange={(e) =>
                  setSettingsDraft({
                    ...settingsDraft,
                    featuredAnnouncement: e.target.value,
                  })
                }
                placeholder="Optional announcement banner..."
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm"
              />
            </div>
            {settingsDraft.maintenanceMode && (
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.admin.maintenanceMessageLabel}
                </label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={settingsDraft.maintenanceMessage || ''}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      maintenanceMessage: e.target.value,
                    })
                  }
                  placeholder="Platform maintenance notice..."
                  className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm"
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Responsive Mobile/Scroll Footer Save Button */}
      <div className="flex justify-end sm:hidden">
        <button
          type="button"
          disabled={busy}
          onClick={() => void onSaveSettings()}
          className="w-full h-10 px-6 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-2"
        >
          <Save className="w-4 h-4" />
          <span>{t.admin.saveSettings}</span>
        </button>
      </div>
    </div>
  );
}
