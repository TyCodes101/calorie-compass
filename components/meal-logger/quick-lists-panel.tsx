import { useRef } from 'react';
import { Download, Search, Settings, Trash2, Upload } from 'lucide-react';

import type { QuickListKind } from '@/components/meal-logger/logger-helpers';
import type { MealTemplate, QuickFood, QuickListsState } from '@/lib/logger-quicklists';

type ExportableQuickListKind = Exclude<QuickListKind, 'recents'>;

export type QuickListsPanelProps = {
  filtered: QuickListsState;
  hasRecents: boolean;
  search: Record<QuickListKind, string>;
  onSearchChange: (kind: QuickListKind, value: string) => void;
  settingsOpen: QuickListKind | null;
  onToggleSettings: (kind: QuickListKind) => void;
  onExport: (kind: ExportableQuickListKind) => void;
  onImport: (kind: ExportableQuickListKind, file: File | null) => void;
  onAddFoods: (foods: QuickFood[], triggerText: string) => void;
  onRemoveFavorite: (foodId: string) => void;
  onClearRecents: () => void;
  onRenameTemplate: (template: MealTemplate) => void;
  onDeleteTemplate: (templateId: string) => void;
  onUseTemplate: (template: MealTemplate) => void;
};

/** Favorites, recent foods and saved meal templates shown in the logger's starter panel. */
export function QuickListsPanel({
  filtered,
  hasRecents,
  search,
  onSearchChange,
  settingsOpen,
  onToggleSettings,
  onExport,
  onImport,
  onAddFoods,
  onRemoveFavorite,
  onClearRecents,
  onRenameTemplate,
  onDeleteTemplate,
  onUseTemplate,
}: QuickListsPanelProps) {
  const favoritesImportRef = useRef<HTMLInputElement | null>(null);
  const templatesImportRef = useRef<HTMLInputElement | null>(null);

  return (
    <div className="mt-4 space-y-4">
      <div className="rounded-[22px] border border-slate-200/80 bg-slate-50/80 p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold text-slate-950">Favorites</p>
          <div className="flex items-center gap-2">
            <p className="text-xs text-slate-500">Tap Add to review</p>
            <button
              type="button"
              onClick={() => onToggleSettings('favorites')}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 transition hover:border-teal-200 hover:text-teal-700"
              aria-label="Favorites settings"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </div>
        <label className="mt-3 flex items-center gap-2 rounded-[16px] border border-slate-200 bg-white px-3 py-2 text-xs text-slate-500">
          <Search className="h-4 w-4 text-slate-400" />
          <span className="sr-only">Search favorites</span>
          <input
            aria-label="Search favorites"
            value={search.favorites}
            onChange={(event) => onSearchChange('favorites', event.target.value)}
            placeholder="Search food or brand"
            className="min-w-0 flex-1 bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400"
          />
        </label>
        {settingsOpen === 'favorites' ? (
          <div className="mt-3 flex flex-wrap gap-2 rounded-[18px] border border-slate-200 bg-white p-3">
            <button type="button" onClick={() => onExport('favorites')} className="app-button-secondary inline-flex items-center gap-2 px-3 py-2 text-xs font-medium">
              <Download className="h-3.5 w-3.5" />
              Export favorites
            </button>
            <button type="button" onClick={() => favoritesImportRef.current?.click()} className="app-button-secondary inline-flex items-center gap-2 px-3 py-2 text-xs font-medium">
              <Upload className="h-3.5 w-3.5" />
              Import favorites
            </button>
            <input
              ref={favoritesImportRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(event) => {
                onImport('favorites', event.target.files?.[0] ?? null);
                event.currentTarget.value = '';
              }}
            />
          </div>
        ) : null}
        <div className="mt-3 grid gap-2">
          {filtered.favorites.slice(0, 6).map((food) => (
            <div key={food.id} className="flex items-center justify-between gap-3 rounded-[18px] border border-slate-200 bg-white px-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-950">{food.name}</p>
                <p className="mt-0.5 text-xs text-slate-500">{Math.round(food.calories)} cal · P {Math.round(food.protein)}g</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => onRemoveFavorite(food.id)}
                  className="app-button-secondary px-3 py-1.5 text-xs font-medium"
                >
                  Remove
                </button>
                <button type="button" onClick={() => onAddFoods([food], `Add favorite: ${food.name}`)} className="app-button-primary px-3 py-1.5 text-xs font-semibold">
                  Add
                </button>
              </div>
            </div>
          ))}
        </div>
        {!filtered.favorites.length ? (
          <div className="app-empty-state mt-3 rounded-[18px] p-4 text-sm text-slate-600">
            <p className="font-semibold text-slate-900">No favorite foods yet</p>
            <p className="mt-1 leading-6">Favorite the foods you repeat, then load them into review without retyping the brand or serving.</p>
          </div>
        ) : null}
      </div>

      <div className="rounded-[22px] border border-slate-200/80 bg-slate-50/80 p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold text-slate-950">Recent foods</p>
          <div className="flex items-center gap-2">
            <p className="text-xs text-slate-500">Loads into review</p>
            <button
              type="button"
              onClick={() => onToggleSettings('recents')}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 transition hover:border-teal-200 hover:text-teal-700"
              aria-label="Recent foods settings"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </div>
        <label className="mt-3 flex items-center gap-2 rounded-[16px] border border-slate-200 bg-white px-3 py-2 text-xs text-slate-500">
          <Search className="h-4 w-4 text-slate-400" />
          <span className="sr-only">Search recent foods</span>
          <input
            aria-label="Search recent foods"
            value={search.recents}
            onChange={(event) => onSearchChange('recents', event.target.value)}
            placeholder="Search food or brand"
            className="min-w-0 flex-1 bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400"
          />
        </label>
        {settingsOpen === 'recents' ? (
          <div className="mt-3 flex flex-wrap gap-2 rounded-[18px] border border-slate-200 bg-white p-3">
            <button
              type="button"
              onClick={onClearRecents}
              disabled={!hasRecents}
              className="inline-flex items-center gap-2 rounded-full border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear recents
            </button>
          </div>
        ) : null}
        <div className="mt-3 grid gap-2">
          {filtered.recents.slice(0, 6).map((food) => (
            <div key={food.id} className="flex items-center justify-between gap-3 rounded-[18px] border border-slate-200 bg-white px-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-950">{food.name}</p>
                <p className="mt-0.5 text-xs text-slate-500">{Math.round(food.calories)} cal · P {Math.round(food.protein)}g</p>
              </div>
              <button type="button" onClick={() => onAddFoods([food], `Add recent: ${food.name}`)} className="app-button-primary shrink-0 px-3 py-1.5 text-xs font-semibold">
                Add
              </button>
            </div>
          ))}
        </div>
        {!filtered.recents.length ? (
          <div className="app-empty-state mt-3 rounded-[18px] p-4 text-sm text-slate-600">
            <p className="font-semibold text-slate-900">No recent foods yet</p>
            <p className="mt-1 leading-6">Saved meals will teach this list your normal repeats, then keep each one reviewable before it saves again.</p>
          </div>
        ) : null}
      </div>

      <div className="rounded-[22px] border border-slate-200/80 bg-slate-50/80 p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold text-slate-950">Saved meals</p>
          <div className="flex items-center gap-2">
            <p className="text-xs text-slate-500">Templates</p>
            <button
              type="button"
              onClick={() => onToggleSettings('templates')}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 transition hover:border-teal-200 hover:text-teal-700"
              aria-label="Template settings"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </div>
        <label className="mt-3 flex items-center gap-2 rounded-[16px] border border-slate-200 bg-white px-3 py-2 text-xs text-slate-500">
          <Search className="h-4 w-4 text-slate-400" />
          <span className="sr-only">Search templates</span>
          <input
            aria-label="Search templates"
            value={search.templates}
            onChange={(event) => onSearchChange('templates', event.target.value)}
            placeholder="Search template name"
            className="min-w-0 flex-1 bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400"
          />
        </label>
        {settingsOpen === 'templates' ? (
          <div className="mt-3 flex flex-wrap gap-2 rounded-[18px] border border-slate-200 bg-white p-3">
            <button type="button" onClick={() => onExport('templates')} className="app-button-secondary inline-flex items-center gap-2 px-3 py-2 text-xs font-medium">
              <Download className="h-3.5 w-3.5" />
              Export templates
            </button>
            <button type="button" onClick={() => templatesImportRef.current?.click()} className="app-button-secondary inline-flex items-center gap-2 px-3 py-2 text-xs font-medium">
              <Upload className="h-3.5 w-3.5" />
              Import templates
            </button>
            <input
              ref={templatesImportRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(event) => {
                onImport('templates', event.target.files?.[0] ?? null);
                event.currentTarget.value = '';
              }}
            />
          </div>
        ) : null}
        <div className="mt-3 grid gap-2">
          {filtered.templates.slice(0, 4).map((template) => (
            <div key={template.id} className="flex items-center justify-between gap-3 rounded-[18px] border border-slate-200 bg-white px-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-950">{template.name}</p>
                <p className="mt-0.5 text-xs text-slate-500">{template.foods.length} item{template.foods.length === 1 ? '' : 's'}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => onRenameTemplate(template)}
                  className="app-button-secondary px-3 py-1.5 text-xs font-medium"
                >
                  Rename
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteTemplate(template.id)}
                  className="app-button-secondary px-3 py-1.5 text-xs font-medium"
                >
                  Delete
                </button>
                <button
                  type="button"
                  onClick={() => onUseTemplate(template)}
                  className="app-button-primary px-3 py-1.5 text-xs font-semibold"
                >
                  Add
                </button>
              </div>
            </div>
          ))}
        </div>
        {!filtered.templates.length ? (
          <div className="app-empty-state mt-3 rounded-[18px] p-4 text-sm text-slate-600">
            <p className="font-semibold text-slate-900">No meal templates yet</p>
            <p className="mt-1 leading-6">Save a reviewed meal as a template when it is a repeatable routine, then reload it for review in one tap.</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
