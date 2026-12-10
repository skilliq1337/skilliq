import React, { useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  CornerDownRight,
  FolderPlus,
  Layers,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n/index.tsx';
import { sanitizeId } from '../../lib/firestoreService.ts';
import {
  ALL_CATEGORY_SECTIONS,
  buildTaxonomyTree,
  categorySupportsSection,
  flattenTaxonomyTree,
  getCategoryBreadcrumb,
  getCategorySections,
  getCategoryWithDescendantIds,
  type TaxonomyTreeNode,
} from '../../shared/telemetry.ts';
import type { Category, CategorySection, Course, Masterclass } from '../../shared/types.ts';

export interface AdminCategoriesPanelProps {
  categories: Category[];
  courses: Course[];
  masterclasses: Masterclass[];
  busy: boolean;
  saveCategory: (category: Category) => Promise<void>;
  onRequestDeleteCategory: (cat: Category) => void;
  setSuccess: (msg: string | null) => void;
}

export function AdminCategoriesPanel({
  categories,
  courses,
  masterclasses,
  busy,
  saveCategory,
  onRequestDeleteCategory,
  setSuccess,
}: AdminCategoriesPanelProps) {
  const { t } = useI18n();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [catName, setCatName] = useState('');
  const [parentId, setParentId] = useState('');
  const [orderIndex, setOrderIndex] = useState<number>(1);
  const [catDesc, setCatDesc] = useState('');
  const [sections, setSections] = useState<CategorySection[]>(() => [...ALL_CATEGORY_SECTIONS]);
  const [sectionPreviewFilter, setSectionPreviewFilter] = useState<'all' | CategorySection>('all');
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());
  const formRef = useRef<HTMLFormElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  const visibleTreeCategories = useMemo(
    () =>
      sectionPreviewFilter === 'all'
        ? categories
        : categories.filter((c) => categorySupportsSection(c, sectionPreviewFilter)),
    [categories, sectionPreviewFilter]
  );

  const taxonomyTree = useMemo(
    () => buildTaxonomyTree(visibleTreeCategories),
    [visibleTreeCategories]
  );
  const flattenedNodes = useMemo(() => flattenTaxonomyTree(categories), [categories]);

  const blockedParentIds = useMemo(
    () => (editingId ? getCategoryWithDescendantIds(categories, editingId) : new Set<string>()),
    [categories, editingId]
  );

  const itemCountsByCatId = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of courses) {
      map.set(c.categoryId, (map.get(c.categoryId) || 0) + 1);
    }
    for (const m of masterclasses) {
      map.set(m.categoryId, (map.get(m.categoryId) || 0) + 1);
    }
    return map;
  }, [courses, masterclasses]);

  const totalSubtreeItems = (catId: string): number => {
    const ids = getCategoryWithDescendantIds(categories, catId);
    let sum = 0;
    for (const id of ids) {
      sum += itemCountsByCatId.get(id) || 0;
    }
    return sum;
  };

  const resetForm = () => {
    setEditingId(null);
    setCatName('');
    setParentId('');
    setOrderIndex(taxonomyTree.roots.length + 1);
    setCatDesc('');
    setSections([...ALL_CATEGORY_SECTIONS]);
  };

  const toggleSection = (sec: CategorySection) => {
    setSections((prev) => {
      const has = prev.includes(sec);
      if (has) {
        if (prev.length <= 1) return prev;
        return ALL_CATEGORY_SECTIONS.filter((s) => s !== sec && prev.includes(s));
      }
      return ALL_CATEGORY_SECTIONS.filter((s) => s === sec || prev.includes(s));
    });
  };

  const sectionLabelFor = (sec: CategorySection) => {
    if (sec === 'courses') return t.nav.courses;
    if (sec === 'projects') return t.nav.projects;
    return t.nav.masterclasses;
  };

  const formatSectionsSummary = (cat: Category) => {
    const secs = getCategorySections(cat);
    if (secs.length === ALL_CATEGORY_SECTIONS.length) {
      return t.admin.allSectionsOption;
    }
    return secs.map(sectionLabelFor).join(' · ');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    const slug = catName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const existing = editingId ? categories.find((c) => c.id === editingId) : undefined;
    const now = new Date().toISOString();
    const cleanParentId =
      parentId && parentId !== editingId && !blockedParentIds.has(parentId) ? parentId : undefined;
    const normalizedSections =
      sections.length > 0
        ? ALL_CATEGORY_SECTIONS.filter((s) => sections.includes(s))
        : [...ALL_CATEGORY_SECTIONS];

    await saveCategory({
      id: existing ? existing.id : sanitizeId(`cat_${slug || Date.now()}`),
      name: catName.trim(),
      slug: existing?.slug || slug || `cat-${Date.now()}`,
      ...(cleanParentId ? { parentId: cleanParentId } : {}),
      orderIndex: Number.isFinite(orderIndex) ? orderIndex : 1,
      description: catDesc.trim(),
      sections: normalizedSections,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    });
    resetForm();
    setSuccess(t.admin.updatedNotice);
  };

  const startEdit = (cat: Category) => {
    setEditingId(cat.id);
    setCatName(cat.name);
    setParentId(cat.parentId || '');
    setOrderIndex(typeof cat.orderIndex === 'number' ? cat.orderIndex : 1);
    setCatDesc(cat.description || '');
    setSections(getCategorySections(cat));
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const startAddChild = (parentCat: Category, siblingCount: number) => {
    setEditingId(null);
    setCatName('');
    setParentId(parentCat.id);
    setOrderIndex(siblingCount + 1);
    setCatDesc('');
    setSections(getCategorySections(parentCat));
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      next.delete(parentCat.id);
      return next;
    });
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    setTimeout(() => nameInputRef.current?.focus(), 60);
  };

  const toggleCollapse = (id: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const parentChain = useMemo(
    () => (parentId ? getCategoryBreadcrumb(categories, parentId) : []),
    [categories, parentId]
  );

  const previewDepth = parentChain.length;
  const levelLabelForDepth = (depth: number) => {
    if (depth === 0) return t.admin.mainCategoryLabel;
    if (depth === 1) return t.admin.subCategoryLabel;
    return `${t.admin.topicLabel} L${depth}`;
  };

  const renderNode = (node: TaxonomyTreeNode): React.ReactNode => {
    const { category: cat, depth, children } = node;
    const hasChildren = children.length > 0;
    const isCollapsed = collapsedIds.has(cat.id);
    const directCount = itemCountsByCatId.get(cat.id) || 0;
    const subtreeCount = totalSubtreeItems(cat.id);
    const indentPx = Math.min(depth, 5) * 20;

    return (
      <div key={cat.id}>
        <div
          className={`py-3 pe-4 ps-3 sm:ps-4 flex flex-wrap items-center justify-between gap-3 transition-colors ${
            depth === 0
              ? 'bg-white dark:bg-slate-900'
              : 'bg-slate-50/50 dark:bg-slate-800/20 hover:bg-slate-50 dark:hover:bg-slate-800/40'
          }`}
        >
          <div
            className="min-w-0 flex-1 flex items-start gap-2"
            style={indentPx > 0 ? { paddingInlineStart: `${indentPx}px` } : undefined}
          >
            {hasChildren ? (
              <button
                type="button"
                onClick={() => toggleCollapse(cat.id)}
                aria-label={isCollapsed ? 'Expand' : 'Collapse'}
                className="w-6 h-6 mt-0.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center text-slate-500 shrink-0"
              >
                {isCollapsed ? (
                  <ChevronRight className="w-4 h-4 rtl:rotate-180" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </button>
            ) : depth > 0 ? (
              <CornerDownRight className="w-4 h-4 mt-1 text-slate-400 shrink-0" />
            ) : (
              <span className="w-6 shrink-0" />
            )}

            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  #{typeof cat.orderIndex === 'number' ? cat.orderIndex : '-'}
                </span>
                <p className={`text-sm truncate ${depth === 0 ? 'font-bold' : 'font-semibold'}`}>
                  {cat.name}
                </p>
                <span className="text-[11px] font-medium text-blue-600 dark:text-blue-400">
                  · {levelLabelForDepth(depth)}
                </span>
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  · {formatSectionsSummary(cat)}
                </span>
              </div>
              <p className="text-xs text-slate-500 font-mono tabular-nums truncate">
                {depth > 0 ? `${node.breadcrumb} · ` : ''}
                {hasChildren ? `${children.length} ${t.admin.subcategoriesCount} · ` : ''}
                {subtreeCount} items ({directCount} direct)
                {cat.description ? ` · ${cat.description}` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => startAddChild(cat, children.length)}
              className="h-8 px-2.5 rounded-lg border border-blue-200 dark:border-blue-900/70 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 text-xs font-medium inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t.admin.addChildCategory}</span>
            </button>
            <button
              type="button"
              onClick={() => startEdit(cat)}
              aria-label={t.admin.editCategory}
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs inline-flex items-center gap-1 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span className="hidden md:inline">{t.admin.editContentItem}</span>
            </button>
            <button
              type="button"
              onClick={() => onRequestDeleteCategory(cat)}
              aria-label={t.common.delete}
              className="h-8 px-2.5 rounded-lg border border-red-200 dark:border-red-900 text-red-600 text-xs hover:bg-red-50 dark:hover:bg-red-950/40"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {hasChildren && !isCollapsed && (
          <div className="divide-y divide-slate-100/80 dark:divide-slate-800/70 border-t border-slate-100 dark:border-slate-800">
            {children.map((child) => renderNode(child))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <form
        ref={formRef}
        onSubmit={handleSubmit}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-blue-600" />
            <div>
              <h2 className="font-display font-bold text-base">
                {editingId ? t.admin.editCategory : t.admin.learningTaxonomyTitle}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                {t.admin.mainCategoryLabel} → {t.admin.subCategoryLabel} → {t.admin.topicLabel}
              </p>
            </div>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs inline-flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" />
              <span>{t.common.cancel}</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="space-y-1">
            <label className="block text-xs font-medium">{t.admin.newCategoryPlaceholder}</label>
            <input
              ref={nameInputRef}
              type="text"
              required
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              placeholder="e.g. Ethical Hacking"
              className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-medium">{t.admin.parentCategoryLabel}</label>
            <select
              value={parentId}
              onChange={(e) => setParentId(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            >
              <option value="">{t.admin.noParentOption}</option>
              {flattenedNodes
                .filter((node) => !blockedParentIds.has(node.category.id))
                .map((node) => (
                  <option key={node.category.id} value={node.category.id}>
                    {node.breadcrumb}
                  </option>
                ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-medium">{t.admin.orderIndexLabel}</label>
            <input
              type="number"
              min={0}
              max={999}
              value={orderIndex}
              onChange={(e) => setOrderIndex(Number(e.target.value))}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono tabular-nums"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-medium">{t.admin.courseDescription}</label>
            <input
              type="text"
              value={catDesc}
              onChange={(e) => setCatDesc(e.target.value)}
              placeholder="Optional description..."
              className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="block text-xs font-medium">{t.admin.categorySectionsLabel}</label>
            <button
              type="button"
              onClick={() => setSections([...ALL_CATEGORY_SECTIONS])}
              className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline"
            >
              {t.admin.allSectionsOption}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {ALL_CATEGORY_SECTIONS.map((sec) => {
              const checked = sections.includes(sec);
              const isOnlySelected = checked && sections.length === 1;
              return (
                <label
                  key={sec}
                  className={`h-9 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-2 cursor-pointer transition-colors ${
                    checked
                      ? 'border-blue-600 bg-blue-50/80 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={isOnlySelected}
                    onChange={() => toggleSection(sec)}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                  />
                  <span>{sectionLabelFor(sec)}</span>
                </label>
              );
            })}
          </div>
        </div>

        {(parentChain.length > 0 || catName.trim()) && (
          <div className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-blue-600 dark:text-blue-400">
              {levelLabelForDepth(previewDepth)}:
            </span>
            <span className="font-mono text-slate-700 dark:text-slate-200">
              {[...parentChain.map((c) => c.name), catName.trim() || '...'].join(' → ')}
            </span>
          </div>
        )}

        <button
          type="submit"
          disabled={busy}
          className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <FolderPlus className="w-3.5 h-3.5" />
          <span>{editingId ? t.admin.saveChanges : t.common.create}</span>
        </button>
      </form>

      {/* Hierarchical Multi-Level Learning Taxonomy Tree */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <span className="font-display font-bold text-sm">
            {t.admin.learningTaxonomyTitle} ({visibleTreeCategories.length})
          </span>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-0.5">
              {(
                [
                  { id: 'all', label: t.common.all },
                  { id: 'courses', label: t.nav.courses },
                  { id: 'projects', label: t.nav.projects },
                  { id: 'masterclasses', label: t.nav.masterclasses },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSectionPreviewFilter(opt.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                    sectionPreviewFilter === opt.id
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {visibleTreeCategories.length > 0 && (
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setCollapsedIds(new Set())}
                  className="text-blue-600 dark:text-blue-400 hover:underline font-medium"
                >
                  Expand all
                </button>
                <button
                  type="button"
                  onClick={() => setCollapsedIds(new Set(categories.map((c) => c.id)))}
                  className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 font-medium"
                >
                  Collapse all
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {taxonomyTree.roots.length === 0 && taxonomyTree.orphans.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">{t.common.noResults}</div>
          ) : (
            <>
              {taxonomyTree.roots.map((rootNode) => renderNode(rootNode))}
              {taxonomyTree.orphans.map((orphanNode) => renderNode(orphanNode))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
