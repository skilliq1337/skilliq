import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Download,
  Edit3,
  Plus,
  Search,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import { useAuth } from '../../contexts/AuthContext.tsx';
import {
  deleteLessonNoteDoc,
  fetchUserLessonNotes,
  sanitizeId,
  saveLessonNoteDoc,
} from '../../lib/firestoreService.ts';
import { formatDuration } from '../../shared/youtube.ts';
import type { LessonNote, LessonNoteTag } from '../../shared/types.ts';

interface SmartNotesPanelProps {
  userId?: string;
  courseId: string;
  courseTitle: string;
  lessonId: string;
  lessonTitle: string;
  videoId: string;
  currentSeconds: number;
}

const TAG_ORDER: LessonNoteTag[] = ['concept', 'question', 'code', 'summary'];

export function SmartNotesPanel({
  userId,
  courseId,
  courseTitle,
  lessonId,
  lessonTitle,
  videoId,
  currentSeconds,
}: SmartNotesPanelProps) {
  const { t } = useI18n();
  const { profile } = useAuth();
  const [notes, setNotes] = useState<LessonNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [tag, setTag] = useState<LessonNoteTag>(profile?.noteSettings?.defaultTag || 'concept');
  const [filterLessonOnly, setFilterLessonOnly] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState('');
  const [saving, setSaving] = useState(false);

  const autoTimestamp = profile?.noteSettings?.autoTimestamp ?? true;

  useEffect(() => {
    if (profile?.noteSettings?.defaultTag) {
      setTag(profile.noteSettings.defaultTag);
    }
  }, [profile?.noteSettings?.defaultTag]);

  const storageKey = userId ? `skilliq_notes_${userId}_${courseId}` : null;

  const getTagLabel = (value: LessonNoteTag): string => {
    switch (value) {
      case 'concept':
        return t.learning.noteTagConcept;
      case 'question':
        return t.learning.noteTagQuestion;
      case 'code':
        return t.learning.noteTagCode;
      case 'summary':
        return t.learning.noteTagSummary;
    }
  };

  useEffect(() => {
    if (!userId) {
      setNotes([]);
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);

    // Load optimistic local cache immediately
    if (storageKey) {
      try {
        const raw = localStorage.getItem(storageKey);
        if (raw) {
          const cached = JSON.parse(raw) as LessonNote[];
          if (Array.isArray(cached)) {
            setNotes(cached);
          }
        }
      } catch {
        // ignore storage errors
      }
    }

    void fetchUserLessonNotes(userId, courseId).then((remoteNotes) => {
      if (!active) return;
      if (remoteNotes.length > 0) {
        setNotes(remoteNotes);
        if (storageKey) {
          try {
            localStorage.setItem(storageKey, JSON.stringify(remoteNotes));
          } catch {
            // ignore
          }
        }
      }
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [courseId, storageKey, userId]);

  const persistLocal = (nextNotes: LessonNote[]) => {
    if (!storageKey) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(nextNotes));
    } catch {
      // ignore storage errors
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    const content = draft.trim();
    if (!content || !userId || saving) return;

    setSaving(true);
    const now = new Date().toISOString();
    const note: LessonNote = {
      id: sanitizeId(`note_${userId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`),
      userId,
      courseId,
      lessonId,
      lessonTitle: lessonTitle.slice(0, 180),
      videoId,
      timestampSeconds: autoTimestamp ? Math.max(0, Math.floor(currentSeconds)) : 0,
      content: content.slice(0, 3000),
      tag,
      createdAt: now,
      updatedAt: now,
    };

    const nextNotes = [note, ...notes];
    setNotes(nextNotes);
    persistLocal(nextNotes);
    setDraft('');

    try {
      await saveLessonNoteDoc(note);
    } catch {
      // local cache already holds the note
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async (note: LessonNote) => {
    const trimmed = editContent.trim();
    if (!trimmed) return;
    const updated: LessonNote = {
      ...note,
      content: trimmed.slice(0, 3000),
      updatedAt: new Date().toISOString(),
    };
    const nextNotes = notes.map((n) => (n.id === note.id ? updated : n));
    setNotes(nextNotes);
    persistLocal(nextNotes);
    setEditingId(null);
    setEditContent('');
    try {
      await saveLessonNoteDoc(updated);
    } catch {
      // keep local update
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    const nextNotes = notes.filter((n) => n.id !== noteId);
    setNotes(nextNotes);
    persistLocal(nextNotes);
    try {
      await deleteLessonNoteDoc(noteId);
    } catch {
      // keep local removal
    }
  };

  const handleExportNotes = () => {
    if (notes.length === 0) return;
    const lines: string[] = [
      `# ${courseTitle}`,
      '',
      ...notes
        .slice()
        .sort((a, b) => a.timestampSeconds - b.timestampSeconds)
        .map((n) => {
          const ts = formatDuration(n.timestampSeconds);
          const lTitle = n.lessonTitle || lessonTitle;
          return `## [${ts}] ${lTitle} (${getTagLabel(n.tag)})\n\n${n.content}\n`;
        }),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${courseTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'notes'}-notes.md`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const visibleNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return notes.filter((n) => {
      if (filterLessonOnly && n.lessonId !== lessonId) return false;
      if (!q) return true;
      return `${n.content} ${n.lessonTitle || ''} ${n.tag}`.toLowerCase().includes(q);
    });
  }, [filterLessonOnly, lessonId, notes, searchQuery]);

  const stampedClock = formatDuration(Math.max(0, Math.floor(currentSeconds)));

  return (
    <div className="flex flex-col h-full">
      {/* Toolbar: Filter Scope + Export */}
      <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-[11px] font-medium">
          <button
            type="button"
            onClick={() => setFilterLessonOnly(true)}
            className={`px-2.5 py-1 rounded-md transition-colors ${
              filterLessonOnly
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            Lesson
          </button>
          <button
            type="button"
            onClick={() => setFilterLessonOnly(false)}
            className={`px-2.5 py-1 rounded-md transition-colors ${
              !filterLessonOnly
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {t.common.all} ({notes.length})
          </button>
        </div>

        <button
          type="button"
          disabled={notes.length === 0}
          onClick={handleExportNotes}
          className="h-7 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-medium inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
        >
          <Download className="w-3 h-3" />
          <span>{t.learning.exportNotes}</span>
        </button>
      </div>

      {/* Add Smart Note Form */}
      <form onSubmit={handleAddNote} className="p-3.5 border-b border-slate-100 dark:border-slate-800 space-y-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {TAG_ORDER.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={tag === item}
              onClick={() => setTag(item)}
              className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors ${
                tag === item
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {getTagLabel(item)}
            </button>
          ))}
        </div>

        <textarea
          rows={3}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={t.learning.smartNotesPlaceholder}
          className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40 resize-none"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
            @ {autoTimestamp ? stampedClock : '0:00'}
          </span>
          <button
            type="submit"
            disabled={!draft.trim() || !userId || saving}
            className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>
              {autoTimestamp ? `${t.learning.captureTimestamp} (${stampedClock})` : t.common.save}
            </span>
          </button>
        </div>
      </form>

      {/* Search notes */}
      {notes.length > 0 && (
        <div className="px-3.5 py-2 border-b border-slate-100 dark:border-slate-800">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute start-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.common.searchPlaceholder}
              className="w-full h-8 ps-8 pe-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </div>
        </div>
      )}

      {/* Notes List */}
      <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[380px] overflow-y-auto">
        {loading ? (
          <div className="p-6 text-center text-xs text-slate-500">{t.common.loading}</div>
        ) : visibleNotes.length === 0 ? (
          <div className="p-6 text-center space-y-2">
            <StickyNote className="w-6 h-6 text-slate-300 dark:text-slate-600 mx-auto" />
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {t.learning.noNotesYet}
            </p>
          </div>
        ) : (
          visibleNotes.map((note) => {
            const isEditing = editingId === note.id;
            return (
              <div key={note.id} className="p-3.5 space-y-2 hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-mono tabular-nums font-semibold text-blue-600 dark:text-blue-400">
                      {formatDuration(note.timestampSeconds)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-slate-600 dark:text-slate-300">
                      {getTagLabel(note.tag)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {!isEditing && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(note.id);
                          setEditContent(note.content);
                        }}
                        aria-label={t.common.edit}
                        className="p-1 rounded hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-500 hover:text-slate-800 dark:hover:text-white"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleDeleteNote(note.id)}
                      aria-label={t.common.delete}
                      className="p-1 rounded hover:bg-red-100 dark:hover:bg-red-950/60 text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {isEditing ? (
                  <div className="space-y-2">
                    <textarea
                      rows={3}
                      value={editContent}
                      onChange={(e) => setEditContent(e.target.value)}
                      className="w-full p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    />
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(null);
                          setEditContent('');
                        }}
                        className="h-7 px-2.5 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] inline-flex items-center gap-1"
                      >
                        <X className="w-3 h-3" />
                        <span>{t.common.cancel}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSaveEdit(note)}
                        className="h-7 px-2.5 rounded-md bg-blue-600 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <Check className="w-3 h-3" />
                        <span>{t.common.save}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                    {note.content}
                  </p>
                )}

                {!filterLessonOnly && note.lessonTitle && (
                  <p className="text-[11px] text-slate-400 truncate">{note.lessonTitle}</p>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
