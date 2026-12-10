import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, FolderGit2, PlaySquare, Search, UserCheck, X } from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import { useAuth } from '../../contexts/AuthContext.tsx';
import { usePlatform } from '../../contexts/PlatformContext.tsx';
import { isProjectCourse, matchesContentLanguages } from '../../shared/learning.ts';

interface SearchCommandModalProps {
  open: boolean;
  onClose: () => void;
  onOpenCourse: (courseId: string) => void;
  onOpenCreator: (channelId: string) => void;
  onOpenMasterclasses: () => void;
}

export function SearchCommandModal({
  open,
  onClose,
  onOpenCourse,
  onOpenCreator,
  onOpenMasterclasses,
}: SearchCommandModalProps) {
  const { t } = useI18n();
  const { contentLanguages } = useAuth();
  const { courses, masterclasses, creators } = usePlatform();
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  const activeContentLangs = contentLanguages;

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matchedCourses = courses
      .filter(
        (c) =>
          c.status === 'published' && matchesContentLanguages(c.language, activeContentLangs)
      )
      .filter((c) => !q || `${c.title} ${c.categoryName} ${c.channelName}`.toLowerCase().includes(q))
      .slice(0, 5);
    const matchedMasterclasses = masterclasses
      .filter(
        (m) =>
          m.status === 'published' && matchesContentLanguages(m.language, activeContentLangs)
      )
      .filter((m) => !q || `${m.title} ${m.categoryName} ${m.channelName}`.toLowerCase().includes(q))
      .slice(0, 4);
    const matchedCreators = creators
      .filter((cr) => !q || `${cr.channelName} ${cr.channelId}`.toLowerCase().includes(q))
      .slice(0, 4);
    return { matchedCourses, matchedMasterclasses, matchedCreators };
  }, [query, courses, masterclasses, creators, activeContentLangs]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 flex items-start justify-center pt-10 sm:pt-20 p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-2xl flex flex-col max-h-[85dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 h-12 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.common.searchPlaceholder}
            className="flex-1 min-w-0 bg-transparent text-sm focus:outline-none"
          />
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700 shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[70dvh] sm:max-h-96 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
          {results.matchedCourses.map((c) => {
            const isProject = isProjectCourse(c);
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  onOpenCourse(c.id);
                  onClose();
                }}
                className="w-full px-4 py-3 flex items-center gap-3 text-start hover:bg-slate-50 dark:hover:bg-slate-800/50"
              >
                {isProject ? (
                  <FolderGit2 className="w-4 h-4 text-amber-600 shrink-0" />
                ) : (
                  <BookOpen className="w-4 h-4 text-blue-600 shrink-0" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate">{c.title}</p>
                  <p className="text-xs text-slate-500">
                    {isProject ? t.projects.badgeLabel : c.categoryName} · {c.channelName}
                  </p>
                </div>
              </button>
            );
          })}

          {results.matchedMasterclasses.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                onOpenMasterclasses();
                onClose();
              }}
              className="w-full px-4 py-3 flex items-center gap-3 text-start hover:bg-slate-50 dark:hover:bg-slate-800/50"
            >
              <PlaySquare className="w-4 h-4 text-amber-600 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium truncate">{m.title}</p>
                <p className="text-xs text-slate-500">
                  {t.nav.masterclasses} · {m.channelName}
                </p>
              </div>
            </button>
          ))}

          {results.matchedCreators.map((cr) => (
            <button
              key={cr.channelId}
              type="button"
              onClick={() => {
                onOpenCreator(cr.channelId);
                onClose();
              }}
              className="w-full px-4 py-3 flex items-center gap-3 text-start hover:bg-slate-50 dark:hover:bg-slate-800/50"
            >
              <UserCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium truncate">{cr.channelName}</p>
                <p className="text-xs text-slate-500">{t.learning.originalCreator}</p>
              </div>
            </button>
          ))}

          {results.matchedCourses.length === 0 &&
            results.matchedMasterclasses.length === 0 &&
            results.matchedCreators.length === 0 && (
              <div className="p-8 text-center text-sm text-slate-500">{t.common.noResults}</div>
            )}
        </div>
      </div>
    </div>
  );
}
