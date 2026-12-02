import {
  useState,
  useMemo,
  useEffect,
  useRef,
  useId,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '@/stores/appStore';
import { loadIconAsDataUrl, useResolvedContent } from '@/services/contentResolver';
import type {
  OptionValue,
  CaseItem,
  InputItem,
  OptionDefinition,
  FolderListOption,
  PathListOption,
} from '@/types/interface';
import { findMxuOptionByKey } from '@/types/specialTasks';
import clsx from 'clsx';
import {
  Info,
  AlertCircle,
  Loader2,
  FileText,
  Link,
  ChevronDown,
  Check,
  GripVertical,
} from 'lucide-react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { getInterfaceLangKey } from '@/i18n';
import { findSwitchCase, resolveOrderedCheckbox } from '@/utils/optionHelpers';
import { isGameFolderToken, resolveGameFolderToken } from '@/utils/gameFolders';
import { resolveGameSettings } from '@/utils/gameSettings';
import { SwitchButton, TextInput, FileInput, TimeInput } from './FormControls';
import { Tooltip } from './ui/Tooltip';
import { toast } from 'sonner';

/** 判断 switch 类型的选项是否有子选项 */
export function switchHasNestedOptions(optionDef: OptionDefinition): boolean {
  if (optionDef.type !== 'switch') return false;
  // SwitchOption 的 cases 是 [CaseItem, CaseItem]，始终有两个元素
  return optionDef.cases.some((c: CaseItem) => c.option && c.option.length > 0);
}

/** 异步加载图标组件 */
function AsyncIcon({
  icon,
  basePath,
  className,
}: {
  icon?: string;
  basePath: string;
  className?: string;
}) {
  const [iconUrl, setIconUrl] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!icon) {
      setIconUrl(undefined);
      return;
    }
    loadIconAsDataUrl(icon, basePath).then(setIconUrl);
  }, [icon, basePath]);

  if (!iconUrl) return null;
  return <img src={iconUrl} alt="" className={className} />;
}

// ============================================================================
// OrderedCheckboxList — checkbox list whose rows can be reordered by dragging
// ============================================================================

interface OrderedCaseRowProps {
  id: string;
  label: string;
  checked: boolean;
  /** 1-based position among the checked items (null when unchecked) */
  rank: number | null;
  disabled?: boolean;
  dragLabel: string;
  onToggle: () => void;
}

function OrderedCaseRow({
  id,
  label,
  checked,
  rank,
  disabled,
  dragLabel,
  onToggle,
}: OrderedCaseRowProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id, disabled });
  const style = {
    // Keep the dragged row on its vertical track
    transform: CSS.Transform.toString(transform ? { ...transform, x: 0 } : null),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={clsx(
        'flex items-center gap-2 px-2 py-1.5 rounded border text-xs transition-colors',
        checked
          ? 'bg-accent/10 border-accent text-text-primary'
          : 'bg-bg-primary border-border text-text-secondary',
        isDragging && 'relative z-10 shadow-md opacity-90',
        disabled && 'opacity-60',
      )}
    >
      <button
        ref={setActivatorNodeRef}
        type="button"
        disabled={disabled}
        aria-label={dragLabel}
        title={dragLabel}
        className={clsx(
          'p-0.5 -ml-0.5 rounded touch-none text-text-muted',
          disabled
            ? 'cursor-not-allowed'
            : 'cursor-grab hover:text-text-primary active:cursor-grabbing',
        )}
        {...attributes}
        {...listeners}
      >
        <GripVertical className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        role="checkbox"
        aria-checked={checked}
        disabled={disabled}
        onClick={onToggle}
        className={clsx(
          'flex items-center gap-2 flex-1 min-w-0 text-left',
          disabled && 'cursor-not-allowed',
        )}
      >
        <span
          className={clsx(
            'flex items-center justify-center w-4 h-4 rounded border flex-shrink-0',
            checked ? 'bg-accent border-accent text-white' : 'border-border',
          )}
        >
          {checked && <Check className="w-3 h-3" />}
        </span>
        <span className="truncate" title={label}>
          {label}
        </span>
      </button>
      {rank !== null && (
        <span className="text-[10px] tabular-nums text-text-muted flex-shrink-0">{rank}</span>
      )}
    </div>
  );
}

interface OrderedCheckboxListProps {
  order: string[];
  checked: string[];
  labels: Record<string, string>;
  disabled?: boolean;
  dragLabel: string;
  onChange: (order: string[], checked: string[]) => void;
}

function OrderedCheckboxList({
  order,
  checked,
  labels,
  disabled,
  dragLabel,
  onChange,
}: OrderedCheckboxListProps) {
  // Drag starts only from the grip handle (rows themselves toggle on click)
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const checkedSet = new Set(checked);

  const emit = (nextOrder: string[], nextChecked: Set<string>) =>
    onChange(
      nextOrder,
      nextOrder.filter((name) => nextChecked.has(name)),
    );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const from = order.indexOf(String(active.id));
    const to = order.indexOf(String(over.id));
    if (from < 0 || to < 0) return;
    emit(arrayMove(order, from, to), checkedSet);
  };

  const toggle = (name: string) => {
    const next = new Set(checkedSet);
    if (next.has(name)) next.delete(name);
    else next.add(name);
    emit(order, next);
  };

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={order} strategy={verticalListSortingStrategy}>
        <div className="flex flex-col gap-1">
          {order.map((name) => (
            <OrderedCaseRow
              key={name}
              id={name}
              label={labels[name] ?? name}
              checked={checkedSet.has(name)}
              rank={checkedSet.has(name) ? checked.indexOf(name) + 1 : null}
              disabled={disabled}
              dragLabel={dragLabel}
              onToggle={() => toggle(name)}
            />
          ))}
        </div>
      </SortableContext>
    </DndContext>
  );
}

// ============================================================================
// FolderInput — text field + three-item dropdown menu
// ============================================================================

interface FolderMenuItem {
  label: string;
  disabled?: boolean;
  danger?: boolean;
  onClick: () => void;
}

function FolderInput({
  value,
  onChange,
  placeholder,
  disabled,
  menuItems,
  readOnly,
  title,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  disabled?: boolean;
  menuItems: FolderMenuItem[];
  /** Shows the value but doesn't let it be typed over (game folder rows) */
  readOnly?: boolean;
  title?: string;
}) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  return (
    <div className="flex gap-2 items-center">
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        readOnly={readOnly}
        title={title}
        className={clsx(
          'flex-1 min-w-0 px-3 py-1.5 rounded-md border text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-1 focus:ring-accent disabled:opacity-50 disabled:cursor-not-allowed',
          readOnly
            ? 'bg-accent/10 border-accent/40 cursor-default'
            : 'bg-bg-primary border-border font-mono',
        )}
      />
      <div className="relative flex-shrink-0" ref={menuRef}>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          disabled={disabled}
          className="flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-bg-tertiary border border-border text-sm text-text-secondary hover:bg-bg-hover hover:text-text-primary transition-colors disabled:opacity-50 disabled:cursor-not-allowed select-none"
          aria-haspopup="menu"
          aria-expanded={open}
        >
          ⋯
        </button>
        {open && (
          <div className="absolute right-0 mt-1 z-50 min-w-[170px] py-1 rounded-lg border border-border bg-bg-secondary shadow-lg">
            {menuItems.map((item) => (
              <button
                key={item.label}
                type="button"
                disabled={item.disabled}
                onClick={() => {
                  setOpen(false);
                  item.onClick();
                }}
                className={clsx(
                  'w-full text-left px-3 py-1.5 text-sm transition-colors',
                  item.disabled
                    ? 'text-text-muted cursor-not-allowed'
                    : item.danger
                      ? 'text-error hover:bg-error/10'
                      : 'text-text-primary hover:bg-bg-hover',
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// ClearFolderDialog — inline confirmation with "delete folder itself" checkbox
// ============================================================================

function ClearFolderDialog({
  folderPath,
  onConfirm,
  onCancel,
}: {
  folderPath: string;
  onConfirm: (deleteFolder: boolean) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [deleteFolder, setDeleteFolder] = useState(false);

  return (
    <div className="mt-2 p-3 rounded-lg border border-error/40 bg-error/5 space-y-3">
      <p className="text-sm text-text-primary">
        {t('options.folder.clearConfirm', 'Send all contents of this folder to the Recycle Bin?')}
      </p>
      <p className="text-xs text-text-muted font-mono truncate" title={folderPath}>
        {folderPath}
      </p>
      <label className="flex items-center gap-2 cursor-pointer select-none">
        <input
          type="checkbox"
          checked={deleteFolder}
          onChange={(e) => setDeleteFolder(e.target.checked)}
          className="w-4 h-4 accent-error rounded"
        />
        <span className="text-sm text-text-secondary">
          {t('options.folder.clearDeleteFolder', 'Also send the folder itself to the Recycle Bin')}
        </span>
      </label>
      <div className="flex gap-2 justify-end">
        <button
          type="button"
          onClick={onCancel}
          className="px-3 py-1.5 rounded-md bg-bg-tertiary border border-border text-sm text-text-secondary hover:bg-bg-hover transition-colors"
        >
          {t('common.cancel', 'Cancel')}
        </button>
        <button
          type="button"
          onClick={() => onConfirm(deleteFolder)}
          className="px-3 py-1.5 rounded-md bg-error text-white text-sm font-medium hover:bg-error/90 transition-colors"
        >
          {t('options.folder.clearConfirmBtn', 'Send to Bin')}
        </button>
      </div>
    </div>
  );
}

// ============================================================================
// FolderListEditor — folder_list option: rows of FolderInput + remove button,
// "Add…" (pick folders) and a "Game folders" dropdown that adds constant game folder tokens
// ============================================================================

function FolderListEditor({
  instanceId,
  optionDef,
  paths,
  onChange,
  disabled,
  header,
  gameFolderLabel,
}: {
  instanceId: string;
  optionDef: FolderListOption;
  paths: string[];
  onChange: (paths: string[]) => void;
  disabled?: boolean;
  header: ReactNode;
  /** Resolves a game folder item's label (already translated) */
  gameFolderLabel: (token: string) => string;
}) {
  const { t } = useTranslation();
  const instances = useAppStore((s) => s.instances);
  const gamePath = resolveGameSettings(instances, instanceId).path;
  const gameFolders = optionDef.game_folders ?? [];

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menuOpen) return;
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [menuOpen]);

  const pickFolders = async (multiple: boolean): Promise<string[]> => {
    try {
      const { open } = await import('@tauri-apps/plugin-dialog');
      const selected = await open({ directory: true, multiple });
      return (Array.isArray(selected) ? selected : selected ? [selected] : []) as string[];
    } catch {
      return []; // cancelled
    }
  };

  const handleAdd = async () => {
    if (disabled) return;
    const picked = await pickFolders(true);
    const fresh = picked.filter((p, i) => !paths.includes(p) && picked.indexOf(p) === i);
    if (fresh.length) onChange([...paths, ...fresh]);
  };

  const setRow = (index: number, value: string) =>
    onChange(paths.map((p, i) => (i === index ? value : p)));

  const handleBrowseRow = async (index: number) => {
    if (disabled) return;
    const [picked] = await pickFolders(false);
    if (picked) setRow(index, picked);
  };

  const handleShowInExplorer = async (entry: string) => {
    const target = isGameFolderToken(entry) ? resolveGameFolderToken(entry, gamePath) : entry;
    if (!target) return;
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('open_file', { filePath: target });
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">{header}</div>
        <div className="flex gap-1.5 flex-shrink-0">
          <button
            type="button"
            onClick={handleAdd}
            disabled={disabled}
            className="px-2.5 py-1 rounded-md bg-accent text-white text-xs font-medium hover:bg-accent-hover transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {t('options.folderList.add', 'Add…')}
          </button>
          {gameFolders.length > 0 && (
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                disabled={disabled}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-bg-tertiary border border-border text-xs text-text-secondary hover:bg-bg-hover hover:text-text-primary transition-colors disabled:opacity-50 disabled:cursor-not-allowed select-none"
              >
                {t('options.folderList.gameFolders', 'Game folders')}
                <ChevronDown className="w-3 h-3" />
              </button>
              {menuOpen && (
                <div className="absolute right-0 mt-1 z-50 min-w-[170px] py-1 rounded-lg border border-border bg-bg-secondary shadow-lg">
                  {gameFolders.map((item) => {
                    const added = paths.includes(item.name);
                    return (
                      <button
                        key={item.name}
                        type="button"
                        disabled={added}
                        onClick={() => {
                          setMenuOpen(false);
                          onChange([...paths, item.name]);
                        }}
                        className={clsx(
                          'w-full flex items-center justify-between gap-3 text-left px-3 py-1.5 text-sm transition-colors',
                          added
                            ? 'text-text-muted cursor-not-allowed'
                            : 'text-text-primary hover:bg-bg-hover',
                        )}
                      >
                        <span>{gameFolderLabel(item.name)}</span>
                        {added && <Check className="w-3.5 h-3.5 flex-shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              if (!disabled) onChange([]);
            }}
            disabled={disabled || paths.length === 0}
            className="px-2.5 py-1 rounded-md bg-bg-tertiary border border-border text-xs text-text-secondary hover:bg-bg-hover transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {t('options.folderList.clearAll', 'Clear All')}
          </button>
        </div>
      </div>
      {paths.length === 0 ? (
        <div className="py-3 text-center text-sm text-text-muted rounded-md border border-dashed border-border">
          {t('options.folderList.empty', 'No folders added yet')}
        </div>
      ) : (
        <div className="space-y-1.5">
          {paths.map((entry, index) => {
            const isToken = isGameFolderToken(entry);
            const resolved = isToken ? resolveGameFolderToken(entry, gamePath) : entry;
            return (
              <div key={index} className="flex items-center gap-1.5">
                <div className="flex-1 min-w-0">
                  <FolderInput
                    value={isToken ? gameFolderLabel(entry) : entry}
                    onChange={(v) => setRow(index, v)}
                    placeholder={t('options.folder.placeholder', 'Select a folder…')}
                    disabled={disabled}
                    readOnly={isToken}
                    title={resolved || undefined}
                    menuItems={[
                      {
                        label: t('options.folder.showInExplorer', 'Show in Explorer'),
                        disabled: !resolved,
                        onClick: () => handleShowInExplorer(entry),
                      },
                      {
                        label: t('options.folder.browse', 'Browse…'),
                        disabled,
                        onClick: () => handleBrowseRow(index),
                      },
                    ]}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!disabled) onChange(paths.filter((_, i) => i !== index));
                  }}
                  disabled={disabled}
                  className="flex-shrink-0 w-7 h-7 flex items-center justify-center rounded-md text-text-muted hover:text-error hover:bg-error/10 transition-colors text-sm disabled:opacity-50 disabled:pointer-events-none"
                  aria-label={t('options.folderList.remove', 'Remove')}
                  title={t('options.folderList.remove', 'Remove')}
                >
                  ✕
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// PathListEditor — path_list option: folders and single files in one list, plus an optional
// "Game folders" dropdown (game_folders) that adds constant game folder tokens like folder_list.
// "Add folders…" / "Add files…" (files limited to the option's file_extensions);
// each row is a FolderInput, its "Browse…" opens the picker that fits the row.
// ============================================================================

/** True if `entry` names a file with one of `exts` (extensions without the dot). */
function isFileEntry(entry: string, exts: string[]): boolean {
  const name = entry.replace(/\\/g, '/').split('/').pop() ?? '';
  const dot = name.lastIndexOf('.');
  return dot > 0 && exts.includes(name.slice(dot + 1).toLowerCase());
}

function PathListEditor({
  instanceId,
  optionDef,
  paths,
  onChange,
  disabled,
  header,
  gameFolderLabel,
}: {
  instanceId: string;
  optionDef: PathListOption;
  paths: string[];
  onChange: (paths: string[]) => void;
  disabled?: boolean;
  header: ReactNode;
  /** Resolves a game folder item's label (already translated) */
  gameFolderLabel: (token: string) => string;
}) {
  const { t } = useTranslation();
  const instances = useAppStore((s) => s.instances);
  const gamePath = resolveGameSettings(instances, instanceId).path;
  const gameFolders = optionDef.game_folders ?? [];

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menuOpen) return;
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [menuOpen]);

  const exts = (optionDef.file_extensions ?? []).map((e) => e.replace(/^\./, '').toLowerCase());

  const pick = async (directory: boolean, multiple: boolean): Promise<string[]> => {
    try {
      const { open } = await import('@tauri-apps/plugin-dialog');
      const selected = await open({
        directory,
        multiple,
        filters:
          !directory && exts.length
            ? [{ name: exts.map((e) => e.toUpperCase()).join(', '), extensions: exts }]
            : undefined,
      });
      return (Array.isArray(selected) ? selected : selected ? [selected] : []) as string[];
    } catch {
      return []; // cancelled
    }
  };

  const addPicked = (picked: string[]) => {
    const fresh = picked.filter((p, i) => !paths.includes(p) && picked.indexOf(p) === i);
    if (fresh.length) onChange([...paths, ...fresh]);
  };

  const setRow = (index: number, value: string) =>
    onChange(paths.map((p, i) => (i === index ? value : p)));

  const handleBrowseRow = async (index: number) => {
    if (disabled) return;
    const [picked] = await pick(!isFileEntry(paths[index], exts), false);
    if (picked) setRow(index, picked);
  };

  const handleShowInExplorer = async (entry: string) => {
    // A game folder token resolves against the game path; a file row opens the folder it is
    // in rather than launching the file itself.
    const target = isGameFolderToken(entry)
      ? resolveGameFolderToken(entry, gamePath)
      : isFileEntry(entry, exts)
        ? entry.replace(/[\\/][^\\/]*$/, '')
        : entry;
    if (!target) return;
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('open_file', { filePath: target });
    } catch {
      /* ignore */
    }
  };

  const addBtn =
    'px-2.5 py-1 rounded-md bg-accent text-white text-xs font-medium hover:bg-accent-hover transition-colors disabled:opacity-50 disabled:cursor-not-allowed';

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">{header}</div>
        <div className="flex gap-1.5 flex-shrink-0">
          <button
            type="button"
            disabled={disabled}
            onClick={async () => {
              if (!disabled) addPicked(await pick(true, true));
            }}
            className={addBtn}
          >
            {t('options.pathList.addFolders', 'Add folders…')}
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={async () => {
              if (!disabled) addPicked(await pick(false, true));
            }}
            className={addBtn}
          >
            {t('options.pathList.addFiles', 'Add files…')}
          </button>
          {gameFolders.length > 0 && (
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                disabled={disabled}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-bg-tertiary border border-border text-xs text-text-secondary hover:bg-bg-hover hover:text-text-primary transition-colors disabled:opacity-50 disabled:cursor-not-allowed select-none"
              >
                {t('options.pathList.gameFolders', 'Game folders')}
                <ChevronDown className="w-3 h-3" />
              </button>
              {menuOpen && (
                <div className="absolute right-0 mt-1 z-50 min-w-[170px] py-1 rounded-lg border border-border bg-bg-secondary shadow-lg">
                  {gameFolders.map((item) => {
                    const added = paths.includes(item.name);
                    return (
                      <button
                        key={item.name}
                        type="button"
                        disabled={added}
                        onClick={() => {
                          setMenuOpen(false);
                          onChange([...paths, item.name]);
                        }}
                        className={clsx(
                          'w-full flex items-center justify-between gap-3 text-left px-3 py-1.5 text-sm transition-colors',
                          added
                            ? 'text-text-muted cursor-not-allowed'
                            : 'text-text-primary hover:bg-bg-hover',
                        )}
                      >
                        <span>{gameFolderLabel(item.name)}</span>
                        {added && <Check className="w-3.5 h-3.5 flex-shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              if (!disabled) onChange([]);
            }}
            disabled={disabled || paths.length === 0}
            className="px-2.5 py-1 rounded-md bg-bg-tertiary border border-border text-xs text-text-secondary hover:bg-bg-hover transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {t('options.pathList.clearAll', 'Clear All')}
          </button>
        </div>
      </div>
      {paths.length === 0 ? (
        <div className="py-3 text-center text-sm text-text-muted rounded-md border border-dashed border-border">
          {t('options.pathList.empty', 'No folders or files added yet')}
        </div>
      ) : (
        <div className="space-y-1.5">
          {paths.map((entry, index) => {
            const isToken = isGameFolderToken(entry);
            const resolved = isToken ? resolveGameFolderToken(entry, gamePath) : entry;
            return (
              <div key={index} className="flex items-center gap-1.5">
                <div className="flex-1 min-w-0">
                  <FolderInput
                    value={isToken ? gameFolderLabel(entry) : entry}
                    onChange={(v) => setRow(index, v)}
                    placeholder={t('options.pathList.placeholder', 'Select a folder or file…')}
                    disabled={disabled}
                    readOnly={isToken}
                    title={resolved || undefined}
                    menuItems={[
                      {
                        label: t('options.folder.showInExplorer', 'Show in Explorer'),
                        disabled: !resolved,
                        onClick: () => handleShowInExplorer(entry),
                      },
                      {
                        label: t('options.folder.browse', 'Browse…'),
                        disabled,
                        onClick: () => handleBrowseRow(index),
                      },
                    ]}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!disabled) onChange(paths.filter((_, i) => i !== index));
                  }}
                  disabled={disabled}
                  className="flex-shrink-0 w-7 h-7 flex items-center justify-center rounded-md text-text-muted hover:text-error hover:bg-error/10 transition-colors text-sm disabled:opacity-50 disabled:pointer-events-none"
                  aria-label={t('options.pathList.remove', 'Remove')}
                  title={t('options.pathList.remove', 'Remove')}
                >
                  ✕
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface OptionEditorProps {
  instanceId: string;
  taskId: string;
  optionKey: string;
  value?: OptionValue;
  /** 嵌套层级，用于缩进显示 */
  depth?: number;
  /** 是否禁用编辑（只读模式） */
  disabled?: boolean;
}

/** 显示带图标的标签（仅标签本身） */
function OptionLabel({
  label,
  icon,
  basePath,
}: {
  label: string;
  icon?: string;
  basePath: string;
}) {
  return (
    <div className="flex items-center gap-1.5 min-w-[80px]">
      {icon && (
        <AsyncIcon
          icon={icon}
          basePath={basePath}
          className="w-4 h-4 object-contain flex-shrink-0"
        />
      )}
      <span className="text-sm text-text-secondary">{label}</span>
    </div>
  );
}

/** 显示选项描述文本（支持文件/URL/直接文本，以及 Markdown/HTML 和本地图片） */
function OptionDescription({
  description,
  basePath,
  translations,
}: {
  description?: string;
  basePath: string;
  translations?: Record<string, string>;
}) {
  const { t } = useTranslation();
  const resolved = useResolvedContent(description, basePath, translations);

  if (!description && !resolved.loading) return null;

  if (resolved.loading) {
    return (
      <div className="flex items-center gap-1.5 text-xs text-text-muted">
        <Loader2 className="w-3 h-3 animate-spin" />
        <span>{t('optionEditor.loadingDescription')}</span>
      </div>
    );
  }

  return (
    <div className="space-y-1">
      {/* 来源提示 */}
      {resolved.loaded && resolved.type !== 'text' && (
        <div className="flex items-center gap-1 text-[10px] text-text-muted">
          {resolved.type === 'file' ? (
            <FileText className="w-3 h-3" />
          ) : (
            <Link className="w-3 h-3" />
          )}
          <span>
            {t(
              resolved.type === 'file'
                ? 'optionEditor.loadedFromFile'
                : 'optionEditor.loadedFromUrl',
            )}
          </span>
        </div>
      )}
      {/* 加载错误提示 */}
      {resolved.error && resolved.type !== 'text' && (
        <div className="flex items-center gap-1 text-[10px] text-warning">
          <AlertCircle className="w-3 h-3" />
          <span>
            {t('optionEditor.loadDescriptionFailed')}: {resolved.error}
          </span>
        </div>
      )}
      {/* 内容 */}
      {resolved.html && (
        <div
          className="text-xs text-text-secondary [&_p]:my-0.5 [&_a]:text-accent [&_a]:hover:underline"
          dangerouslySetInnerHTML={{ __html: resolved.html }}
        />
      )}
    </div>
  );
}

/** 输入字段组件，支持验证 */
function InputField({
  input,
  value,
  onChange,
  langKey,
  resolveI18nText,
  basePath,
  disabled,
  isMxuOption = false,
  t,
}: {
  input: InputItem;
  value: string;
  onChange: (val: string) => void;
  langKey: string;
  resolveI18nText: (text: string | undefined, lang: string) => string;
  basePath: string;
  disabled?: boolean;
  isMxuOption?: boolean;
  t?: (key: string) => string;
}) {
  // 对于 MXU 内置选项，使用 t() 翻译
  const inputLabel =
    isMxuOption && t
      ? t(input.label || input.name)
      : resolveI18nText(input.label, langKey) || input.name;
  const inputDescription =
    isMxuOption && t
      ? input.description
        ? t(input.description)
        : undefined
      : resolveI18nText(input.description, langKey);
  const patternMsg =
    isMxuOption && t
      ? input.pattern_msg
        ? t(input.pattern_msg)
        : undefined
      : resolveI18nText(input.pattern_msg, langKey);
  const inputPlaceholder =
    isMxuOption && t
      ? input.placeholder
        ? t(input.placeholder)
        : input.default || undefined
      : resolveI18nText(input.placeholder, langKey) || input.default || undefined;

  // 验证输入
  const validationError = useMemo(() => {
    if (!input.verify || !value) return null;
    try {
      const regex = new RegExp(input.verify);
      if (!regex.test(value)) {
        return patternMsg || `输入不符合格式要求`;
      }
    } catch {
      // 正则无效，跳过验证
    }
    return null;
  }, [input.verify, value, patternMsg]);

  return (
    <div className="space-y-1">
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          {input.icon && (
            <AsyncIcon
              icon={input.icon}
              basePath={basePath}
              className="w-4 h-4 object-contain flex-shrink-0"
            />
          )}
          <span className="text-sm text-text-tertiary truncate">{inputLabel}</span>
          {inputDescription && (
            <Tooltip content={inputDescription} side="top" align="start" maxWidth="max-w-[200px]">
              <Info className="w-3.5 h-3.5 text-text-muted cursor-help flex-shrink-0" />
            </Tooltip>
          )}
        </div>
        {input.input_type === 'file' ? (
          <FileInput
            value={value}
            onChange={onChange}
            placeholder={inputPlaceholder}
            disabled={disabled}
            className="w-[30%] flex-shrink-0"
          />
        ) : input.input_type === 'time' ? (
          <TimeInput
            value={value}
            onChange={onChange}
            disabled={disabled}
            className="w-[30%] flex-shrink-0"
          />
        ) : (
          <TextInput
            value={value}
            onChange={onChange}
            placeholder={inputPlaceholder}
            disabled={disabled}
            hasError={!!validationError}
            className="w-[30%] flex-shrink-0"
            type={input.pipeline_type === 'int' ? 'number' : 'text'}
            inputMode={input.pipeline_type === 'int' ? 'numeric' : undefined}
            step={input.pipeline_type === 'int' ? 1 : undefined}
            integerOnly={input.pipeline_type === 'int'}
          />
        )}
      </div>
      {validationError && (
        <div className="flex items-center gap-1 text-xs text-error justify-end">
          <AlertCircle className="w-3 h-3" />
          <span>{validationError}</span>
        </div>
      )}
    </div>
  );
}

export function OptionEditor({
  instanceId,
  taskId,
  optionKey,
  value,
  depth = 0,
  disabled = false,
}: OptionEditorProps) {
  const { t } = useTranslation();
  const {
    projectInterface,
    setTaskOptionValue,
    resolveI18nText,
    language,
    basePath,
    interfaceTranslations,
    instances,
  } = useAppStore();

  // 支持 MXU 内置选项定义（检查 optionKey 是否以 __MXU_ 开头）
  const isMxuOption = optionKey.startsWith('__MXU_');
  // 通过 optionKey 从所有注册的特殊任务中反查选项定义
  const mxuOptionDef = isMxuOption ? findMxuOptionByKey(optionKey) : null;
  const optionDef = isMxuOption ? mxuOptionDef : projectInterface?.option?.[optionKey];

  // 获取当前任务的所有选项值（用于嵌套选项）
  const allOptionValues = useMemo(() => {
    const instance = instances.find((i) => i.id === instanceId);
    const task = instance?.selectedTasks.find((t) => t.id === taskId);
    return task?.optionValues || {};
  }, [instances, instanceId, taskId]);
  if (!optionDef) return null;

  const langKey = getInterfaceLangKey(language);
  // 对于 MXU 内置选项，使用 t() 翻译
  const optionLabel = isMxuOption
    ? t(optionDef.label || optionKey)
    : resolveI18nText(optionDef.label, langKey) || optionKey;
  const optionDescription = isMxuOption
    ? optionDef.description
      ? t(optionDef.description)
      : undefined
    : resolveI18nText(optionDef.description, langKey);
  const translations = interfaceTranslations[langKey];
  // 获取当前选中的 case（用于渲染嵌套选项）
  const getSelectedCase = (): CaseItem | undefined => {
    if (optionDef.type === 'switch') {
      const isChecked = value?.type === 'switch' ? value.value : false;
      return findSwitchCase(optionDef.cases, isChecked);
    }
    if (optionDef.type === 'select' || !optionDef.type) {
      const caseName =
        value?.type === 'select'
          ? value.caseName
          : optionDef.default_case || optionDef.cases?.[0]?.name;
      return optionDef.cases?.find((c) => c.name === caseName);
    }
    return undefined;
  };

  const selectedCase = getSelectedCase();
  const nestedOptionKeys = selectedCase?.option || [];

  // Switch 类型
  if (optionDef.type === 'switch') {
    const isChecked = value?.type === 'switch' ? value.value : false;
    const handleToggleSwitch = () => {
      if (disabled) return;
      setTaskOptionValue(instanceId, taskId, optionKey, {
        type: 'switch',
        value: !isChecked,
      });
    };
    const handleSwitchRowKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
      if (event.target !== event.currentTarget) return;
      if (event.repeat) return;
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      handleToggleSwitch();
    };

    return (
      <div className={clsx('space-y-3', depth > 0 && 'ml-4 pl-3 border-l-2 border-border')}>
        <div
          className={clsx(
            'flex items-center justify-between gap-3 rounded-md px-2 py-1.5 -mx-2 transition-colors',
            !disabled && 'cursor-pointer hover:bg-bg-hover',
            disabled && 'cursor-not-allowed',
          )}
          onClick={(e) => {
            if ((e.target as HTMLElement).closest('a')) return;
            handleToggleSwitch();
          }}
          onKeyDown={handleSwitchRowKeyDown}
          role="switch"
          tabIndex={disabled ? -1 : 0}
          aria-checked={isChecked}
          aria-disabled={disabled}
        >
          <div className="min-w-0 flex-1 max-w-[60%]">
            <OptionLabel label={optionLabel} icon={optionDef.icon} basePath={basePath} />
            <OptionDescription
              description={optionDescription}
              basePath={basePath}
              translations={translations}
            />
          </div>
          <div className="pointer-events-none flex-shrink-0" aria-hidden="true">
            <SwitchButton
              value={isChecked}
              onChange={handleToggleSwitch}
              disabled={disabled}
              tabIndex={-1}
            />
          </div>
        </div>
        {/* 渲染嵌套选项 */}
        {nestedOptionKeys.length > 0 && (
          <div className="space-y-3">
            {nestedOptionKeys.map((nestedKey) => (
              <OptionEditor
                key={nestedKey}
                instanceId={instanceId}
                taskId={taskId}
                optionKey={nestedKey}
                value={allOptionValues[nestedKey]}
                depth={depth + 1}
                disabled={disabled}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  // Checkbox 类型 (多选)
  if (optionDef.type === 'checkbox') {
    const selectedCases =
      value?.type === 'checkbox' ? value.caseNames : optionDef.default_case || [];

    return (
      <div className={clsx('space-y-3', depth > 0 && 'ml-4 pl-3 border-l-2 border-border')}>
        <OptionLabel label={optionLabel} icon={optionDef.icon} basePath={basePath} />
        <OptionDescription
          description={optionDescription}
          basePath={basePath}
          translations={translations}
        />
        <div className="grid grid-cols-4 gap-1">
          {optionDef.cases.map((caseItem) => {
            const caseLabel = isMxuOption
              ? t(caseItem.label || caseItem.name)
              : resolveI18nText(caseItem.label, langKey) || caseItem.name;
            const isChecked = selectedCases.includes(caseItem.name);
            return (
              <button
                key={caseItem.name}
                type="button"
                onClick={() => {
                  if (disabled) return;
                  const newCases = isChecked
                    ? selectedCases.filter((n) => n !== caseItem.name)
                    : [...selectedCases, caseItem.name];
                  setTaskOptionValue(instanceId, taskId, optionKey, {
                    type: 'checkbox',
                    caseNames: newCases,
                  });
                }}
                disabled={disabled}
                className={clsx(
                  'px-2 py-1.5 text-xs rounded border transition-colors truncate',
                  isChecked
                    ? 'bg-accent text-white border-accent'
                    : 'bg-bg-primary text-text-secondary border-border hover:border-accent hover:text-accent',
                  disabled && 'opacity-60 cursor-not-allowed',
                )}
                title={caseLabel}
              >
                {caseLabel}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // Ordered checkbox 类型 (可拖拽排序的多选)
  if (optionDef.type === 'ordered_checkbox') {
    const { order, checked } = resolveOrderedCheckbox(optionDef, value);
    const labels: Record<string, string> = {};
    for (const caseItem of optionDef.cases) {
      labels[caseItem.name] = isMxuOption
        ? t(caseItem.label || caseItem.name)
        : resolveI18nText(caseItem.label, langKey) || caseItem.name;
    }

    return (
      <div className={clsx('space-y-3', depth > 0 && 'ml-4 pl-3 border-l-2 border-border')}>
        <OptionLabel label={optionLabel} icon={optionDef.icon} basePath={basePath} />
        <OptionDescription
          description={optionDescription}
          basePath={basePath}
          translations={translations}
        />
        <OrderedCheckboxList
          order={order}
          checked={checked}
          labels={labels}
          disabled={disabled}
          dragLabel={t('optionEditor.dragToReorder')}
          onChange={(nextOrder, nextChecked) =>
            setTaskOptionValue(instanceId, taskId, optionKey, {
              type: 'ordered_checkbox',
              order: nextOrder,
              checked: nextChecked,
            })
          }
        />
      </div>
    );
  }

  // Input 类型
  if (optionDef.type === 'input') {
    const inputValues = value?.type === 'input' ? value.values : {};

    return (
      <div className={clsx('space-y-3', depth > 0 && 'ml-4 pl-3 border-l-2 border-border')}>
        <div className="max-w-[60%]">
          <OptionLabel label={optionLabel} icon={optionDef.icon} basePath={basePath} />
          <OptionDescription
            description={optionDescription}
            basePath={basePath}
            translations={translations}
          />
        </div>
        {optionDef.inputs.map((input) => {
          const inputValue = inputValues[input.name] ?? input.default ?? '';

          return (
            <InputField
              key={input.name}
              input={input}
              value={inputValue}
              onChange={(newVal) => {
                if (disabled) return;
                setTaskOptionValue(instanceId, taskId, optionKey, {
                  type: 'input',
                  values: { ...inputValues, [input.name]: newVal },
                });
              }}
              langKey={langKey}
              resolveI18nText={resolveI18nText}
              basePath={basePath}
              disabled={disabled}
              isMxuOption={isMxuOption}
              t={t}
            />
          );
        })}
      </div>
    );
  }

  // ── Folder 类型 ────────────────────────────────────────────────────────────
  if (optionDef.type === 'folder') {
    const folderPath = value?.type === 'folder' ? value.path : (optionDef.default ?? '');
    const [showClearDialog, setShowClearDialog] = useState(false);

    const setPath = (p: string) => {
      if (!disabled) setTaskOptionValue(instanceId, taskId, optionKey, { type: 'folder', path: p });
    };

    const handleBrowse = async () => {
      if (disabled) return;
      try {
        const { open } = await import('@tauri-apps/plugin-dialog');
        const selected = await open({ directory: true, multiple: false });
        if (typeof selected === 'string' && selected) setPath(selected);
      } catch {
        /* cancelled */
      }
    };

    const handleShowInExplorer = async () => {
      if (!folderPath) return;
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('open_file', { filePath: folderPath });
      } catch {
        /* ignore */
      }
    };

    const handleClearConfirm = async (deleteFolder: boolean) => {
      setShowClearDialog(false);
      if (!folderPath) return;
      // Loading toast, replaced in place by the success/error toast (same id)
      const toastId = toast.loading('Sending to Recycle Bin…');
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        const result = await invoke<{ ok: boolean; error: string }>('kkafio_trash', {
          path: folderPath,
          deleteFolder,
        });
        if (!result.ok) {
          toast.error(`Failed to send to Recycle Bin:\n${result.error}`, { id: toastId });
        } else {
          toast.success(
            deleteFolder ? 'Folder sent to Recycle Bin' : 'Folder contents sent to Recycle Bin',
            { id: toastId },
          );
          if (deleteFolder) setPath('');
        }
      } catch (e) {
        toast.error(`Failed to send to Recycle Bin: ${e}`, { id: toastId });
      }
    };

    const menuItems = [
      {
        label: t('options.folder.showInExplorer', 'Show in Explorer'),
        disabled: !folderPath,
        onClick: handleShowInExplorer,
      },
      {
        label: t('options.folder.browse', 'Browse…'),
        disabled: disabled,
        onClick: handleBrowse,
      },
      {
        label: t('options.folder.clear', 'Clear contents…'),
        disabled: disabled || !folderPath,
        danger: true,
        onClick: () => setShowClearDialog(true),
      },
    ];

    return (
      <div className={clsx('space-y-1.5', depth > 0 && 'ml-4 pl-3 border-l-2 border-border')}>
        <OptionLabel label={optionLabel} icon={optionDef.icon} basePath={basePath} />
        <OptionDescription
          description={optionDescription}
          basePath={basePath}
          translations={translations}
        />
        <FolderInput
          value={folderPath}
          onChange={setPath}
          placeholder={optionDef.placeholder ?? t('options.folder.placeholder', 'Select a folder…')}
          disabled={disabled}
          menuItems={menuItems}
        />
        {showClearDialog && folderPath && (
          <ClearFolderDialog
            folderPath={folderPath}
            onConfirm={handleClearConfirm}
            onCancel={() => setShowClearDialog(false)}
          />
        )}
      </div>
    );
  }

  // ── FileList 类型 ─────────────────────────────────────────────────────────
  if (optionDef.type === 'file_list') {
    const filePaths: string[] =
      value?.type === 'file_list' ? value.paths : (optionDef.default ?? []);

    const setFiles = (paths: string[]) => {
      setTaskOptionValue(instanceId, taskId, optionKey, { type: 'file_list', paths });
    };

    const handleAdd = async () => {
      if (disabled) return;
      try {
        const { open } = await import('@tauri-apps/plugin-dialog');
        const filterName = optionDef.file_filter?.replace(/\s*\(.*\)/, '') ?? 'Files';
        const exts = (optionDef.file_filter?.match(/\*\.(\w+)/g) ?? []).map((e) =>
          e.replace('*.', ''),
        );
        const selected = await open({
          multiple: true,
          filters: exts.length ? [{ name: filterName, extensions: exts }] : undefined,
        });
        const newPaths = (
          Array.isArray(selected) ? selected : selected ? [selected] : []
        ) as string[];
        setFiles([...filePaths, ...newPaths.filter((p) => !filePaths.includes(p))]);
      } catch {
        /* cancelled */
      }
    };

    return (
      <div className={clsx('space-y-1.5', depth > 0 && 'ml-4 pl-3 border-l-2 border-border')}>
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <OptionLabel label={optionLabel} icon={optionDef.icon} basePath={basePath} />
            <OptionDescription
              description={optionDescription}
              basePath={basePath}
              translations={translations}
            />
          </div>
          <div className="flex gap-1.5 flex-shrink-0">
            <button
              type="button"
              onClick={handleAdd}
              disabled={disabled}
              className="px-2.5 py-1 rounded-md bg-accent text-white text-xs font-medium hover:bg-accent-hover transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {t('options.fileList.add', 'Add…')}
            </button>
            <button
              type="button"
              onClick={() => {
                if (!disabled) setFiles([]);
              }}
              disabled={disabled || filePaths.length === 0}
              className="px-2.5 py-1 rounded-md bg-bg-tertiary border border-border text-xs text-text-secondary hover:bg-bg-hover transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {t('options.fileList.clearAll', 'Clear All')}
            </button>
          </div>
        </div>
        {filePaths.length === 0 ? (
          <div className="py-3 text-center text-sm text-text-muted rounded-md border border-dashed border-border">
            {t('options.fileList.empty', 'No files added yet')}
          </div>
        ) : (
          <div className="rounded-md border border-border divide-y divide-border overflow-hidden">
            {filePaths.map((p) => (
              <div
                key={p}
                className="flex items-center gap-2 px-2.5 py-1.5 group hover:bg-bg-hover"
              >
                {/* Show only the filename; full path visible via native tooltip on hover */}
                <span
                  className="flex-1 min-w-0 text-xs text-text-secondary font-mono truncate"
                  title={p}
                >
                  {p.replace(/\\/g, '/').split('/').pop() ?? p}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (!disabled) setFiles(filePaths.filter((x) => x !== p));
                  }}
                  disabled={disabled}
                  className="flex-shrink-0 w-5 h-5 flex items-center justify-center rounded opacity-0 group-hover:opacity-100 text-text-muted hover:text-error hover:bg-error/10 transition-all text-xs disabled:pointer-events-none"
                  aria-label="Remove"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // ── FolderList 类型 ───────────────────────────────────────────────────────
  if (optionDef.type === 'folder_list') {
    const folderPaths: string[] =
      value?.type === 'folder_list' ? value.paths : (optionDef.default ?? []);
    const gameFolderLabel = (token: string) => {
      const item = optionDef.game_folders?.find((g) => g.name === token);
      return resolveI18nText(item?.label, langKey) || token;
    };

    return (
      <div className={clsx(depth > 0 && 'ml-4 pl-3 border-l-2 border-border')}>
        <FolderListEditor
          instanceId={instanceId}
          optionDef={optionDef}
          paths={folderPaths}
          disabled={disabled}
          gameFolderLabel={gameFolderLabel}
          onChange={(paths) =>
            setTaskOptionValue(instanceId, taskId, optionKey, { type: 'folder_list', paths })
          }
          header={
            <>
              <OptionLabel label={optionLabel} icon={optionDef.icon} basePath={basePath} />
              <OptionDescription
                description={optionDescription}
                basePath={basePath}
                translations={translations}
              />
            </>
          }
        />
      </div>
    );
  }

  // ── PathList 类型 ─────────────────────────────────────────────────────────
  if (optionDef.type === 'path_list') {
    const listPaths: string[] =
      value?.type === 'path_list' ? value.paths : (optionDef.default ?? []);

    return (
      <div className={clsx(depth > 0 && 'ml-4 pl-3 border-l-2 border-border')}>
        <PathListEditor
          instanceId={instanceId}
          optionDef={optionDef}
          paths={listPaths}
          disabled={disabled}
          gameFolderLabel={(token) => {
            const item = optionDef.game_folders?.find((g) => g.name === token);
            return resolveI18nText(item?.label, langKey) || token;
          }}
          onChange={(paths) =>
            setTaskOptionValue(instanceId, taskId, optionKey, { type: 'path_list', paths })
          }
          header={
            <>
              <OptionLabel label={optionLabel} icon={optionDef.icon} basePath={basePath} />
              <OptionDescription
                description={optionDescription}
                basePath={basePath}
                translations={translations}
              />
            </>
          }
        />
      </div>
    );
  }

  // ── TextArea 类型 ─────────────────────────────────────────────────────────
  if (optionDef.type === 'textarea') {
    const text = value?.type === 'textarea' ? value.text : (optionDef.default ?? '');

    const setText = (newText: string) => {
      if (!disabled)
        setTaskOptionValue(instanceId, taskId, optionKey, { type: 'textarea', text: newText });
    };

    return (
      <div className={clsx('space-y-1.5', depth > 0 && 'ml-4 pl-3 border-l-2 border-border')}>
        <div>
          <OptionLabel label={optionLabel} icon={optionDef.icon} basePath={basePath} />
          <OptionDescription
            description={optionDescription}
            basePath={basePath}
            translations={translations}
          />
        </div>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={optionDef.placeholder ?? ''}
          disabled={disabled}
          rows={6}
          className="w-full px-3 py-2 rounded-md bg-bg-primary border border-border text-sm text-text-primary placeholder:text-text-muted font-mono resize-y focus:outline-none focus:ring-1 focus:ring-accent disabled:opacity-50 disabled:cursor-not-allowed"
        />
      </div>
    );
  }

  // Select 类型 (默认)
  const selectedCaseName =
    value?.type === 'select' ? value.caseName : optionDef.default_case || optionDef.cases[0]?.name;

  // 选项超过 4 个时使用 ComboBox（带搜索功能）
  const useComboBox = optionDef.cases.length > 4;
  const SelectComponent = useComboBox ? OptionSelectComboBox : OptionSelectDropdown;

  return (
    <div className={clsx('space-y-3', depth > 0 && 'ml-4 pl-3 border-l-2 border-border')}>
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1 max-w-[60%]">
          <OptionLabel label={optionLabel} icon={optionDef.icon} basePath={basePath} />
          <OptionDescription
            description={optionDescription}
            basePath={basePath}
            translations={translations}
          />
        </div>
        <SelectComponent
          className="w-[30%] flex-shrink-0 ml-auto"
          value={selectedCaseName}
          disabled={disabled}
          basePath={basePath}
          options={optionDef.cases.map((caseItem) => {
            const label = isMxuOption
              ? t(caseItem.label || caseItem.name)
              : resolveI18nText(caseItem.label, langKey) || caseItem.name;
            return {
              value: caseItem.name,
              label,
              icon: caseItem.icon,
            };
          })}
          onChange={(next) => {
            if (disabled) return;
            setTaskOptionValue(instanceId, taskId, optionKey, {
              type: 'select',
              caseName: next,
            });
          }}
        />
      </div>
      {/* 渲染嵌套选项 */}
      {nestedOptionKeys.length > 0 && (
        <div className="space-y-3">
          {nestedOptionKeys.map((nestedKey) => (
            <OptionEditor
              key={nestedKey}
              instanceId={instanceId}
              taskId={taskId}
              optionKey={nestedKey}
              value={allOptionValues[nestedKey]}
              depth={depth + 1}
              disabled={disabled}
            />
          ))}
        </div>
      )}
    </div>
  );
}

interface OptionSelectDropdownProps {
  value: string;
  options: { value: string; label: string; icon?: string }[];
  disabled?: boolean;
  className?: string;
  basePath: string;
  onChange: (value: string) => void;
}

function OptionSelectDropdown({
  value,
  options,
  disabled = false,
  className,
  basePath,
  onChange,
}: OptionSelectDropdownProps) {
  const triggerId = useId();
  const listboxId = useId();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const listboxRef = useRef<HTMLDivElement | null>(null);

  const initialIndex = Math.max(
    0,
    options.findIndex((opt) => opt.value === value),
  );
  const [activeIndex, setActiveIndex] = useState(initialIndex);

  const selectedOption = options.find((opt) => opt.value === value) ?? options[0];

  // 点击外部关闭
  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  // 打开时初始化活动项并将焦点移动到列表
  useEffect(() => {
    if (open && !disabled) {
      const index = Math.max(
        0,
        options.findIndex((opt) => opt.value === value),
      );
      setActiveIndex(index);
      setTimeout(() => {
        listboxRef.current?.focus();
      }, 0);
    }
  }, [open, disabled, options, value]);

  const closeAndFocusTrigger = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      setOpen((prev) => !prev);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
    } else if (event.key === 'Escape') {
      if (open) {
        event.preventDefault();
        setOpen(false);
      }
    }
  };

  const handleListboxKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => Math.min(options.length - 1, prev + 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => Math.max(0, prev - 1));
    } else if (event.key === 'Home') {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setActiveIndex(options.length - 1);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closeAndFocusTrigger();
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      const opt = options[activeIndex];
      if (opt) {
        onChange(opt.value);
        closeAndFocusTrigger();
      }
    }
  };

  const isDisabled = disabled || options.length === 0;

  return (
    <div ref={containerRef} className={clsx('relative', className)}>
      <button
        type="button"
        id={triggerId}
        ref={triggerRef}
        disabled={isDisabled}
        className={clsx(
          'w-full px-3 py-1.5 text-sm rounded-md border flex items-center justify-between gap-2',
          'bg-bg-secondary text-text-primary border-border',
          'focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent/20',
          isDisabled
            ? 'cursor-not-allowed opacity-60'
            : 'cursor-pointer hover:bg-bg-hover transition-colors',
        )}
        onClick={() => {
          if (isDisabled) return;
          setOpen((prev) => !prev);
        }}
        onKeyDown={handleTriggerKeyDown}
        role="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
      >
        <span className="flex items-center gap-1.5 truncate">
          {selectedOption?.icon && (
            <AsyncIcon
              icon={selectedOption.icon}
              basePath={basePath}
              className="w-4 h-4 object-contain flex-shrink-0"
            />
          )}
          {selectedOption?.label}
        </span>
        <ChevronDown
          className={clsx('w-4 h-4 text-text-secondary transition-transform', open && 'rotate-180')}
        />
      </button>

      {open && !isDisabled && (
        <div
          id={listboxId}
          ref={listboxRef}
          className="absolute z-20 mt-1 w-full max-h-60 overflow-y-auto rounded-lg border border-border bg-bg-primary shadow-lg outline-none"
          role="listbox"
          aria-labelledby={triggerId}
          tabIndex={-1}
          onKeyDown={handleListboxKeyDown}
        >
          {options.map((opt, index) => {
            const isSelected = opt.value === value;
            const isActive = index === activeIndex;
            const optionId = `${listboxId}-option-${opt.value}`;
            return (
              <button
                key={optionId}
                id={optionId}
                type="button"
                onClick={() => {
                  onChange(opt.value);
                  closeAndFocusTrigger();
                }}
                className={clsx(
                  'w-full px-3 py-2 text-left text-sm flex items-center justify-between gap-2',
                  isActive
                    ? 'bg-bg-active text-text-primary'
                    : isSelected
                      ? 'bg-accent/10 text-accent'
                      : 'text-text-primary hover:bg-bg-hover',
                )}
                role="option"
                aria-selected={isSelected}
              >
                <span className="flex items-center gap-1.5 truncate">
                  {opt.icon && (
                    <AsyncIcon
                      icon={opt.icon}
                      basePath={basePath}
                      className="w-4 h-4 object-contain flex-shrink-0"
                    />
                  )}
                  {opt.label}
                </span>
                {isSelected && <Check className="w-4 h-4 flex-shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** 带搜索功能的 ComboBox 组件（用于选项数量较多时） */
function OptionSelectComboBox({
  value,
  options,
  disabled = false,
  className,
  basePath,
  onChange,
}: OptionSelectDropdownProps) {
  const { t } = useTranslation();
  const triggerId = useId();
  const listboxId = useId();
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listboxRef = useRef<HTMLDivElement | null>(null);

  const selectedOption = options.find((opt) => opt.value === value) ?? options[0];

  // 过滤选项
  const filteredOptions = useMemo(() => {
    if (!searchQuery.trim()) return options;
    const query = searchQuery.toLowerCase();
    return options.filter(
      (opt) => opt.label.toLowerCase().includes(query) || opt.value.toLowerCase().includes(query),
    );
  }, [options, searchQuery]);

  const [activeIndex, setActiveIndex] = useState(0);

  // 点击外部关闭
  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
        setSearchQuery('');
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  // 打开时聚焦输入框并重置搜索
  useEffect(() => {
    if (open && !disabled) {
      setSearchQuery('');
      setActiveIndex(0);
      setTimeout(() => {
        inputRef.current?.focus();
      }, 0);
    }
  }, [open, disabled]);

  // 当过滤结果变化时，重置活动索引
  useEffect(() => {
    setActiveIndex(0);
  }, [filteredOptions.length]);

  const closeAndFocusTrigger = () => {
    setOpen(false);
    setSearchQuery('');
    triggerRef.current?.focus();
  };

  const handleTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      setOpen((prev) => !prev);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
    } else if (event.key === 'Escape') {
      if (open) {
        event.preventDefault();
        setOpen(false);
        setSearchQuery('');
      }
    }
  };

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => Math.min(filteredOptions.length - 1, prev + 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => Math.max(0, prev - 1));
    } else if (event.key === 'Home') {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setActiveIndex(filteredOptions.length - 1);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closeAndFocusTrigger();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const opt = filteredOptions[activeIndex];
      if (opt) {
        onChange(opt.value);
        closeAndFocusTrigger();
      }
    }
  };

  // 滚动活动项到视图中
  useEffect(() => {
    if (!open || !listboxRef.current) return;
    const activeElement = listboxRef.current.querySelector(`[data-index="${activeIndex}"]`);
    if (activeElement) {
      activeElement.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex, open]);

  const isDisabled = disabled || options.length === 0;

  return (
    <div ref={containerRef} className={clsx('relative', className)}>
      <button
        type="button"
        id={triggerId}
        ref={triggerRef}
        disabled={isDisabled}
        className={clsx(
          'w-full px-3 py-1.5 text-sm rounded-md border flex items-center justify-between gap-2',
          'bg-bg-secondary text-text-primary border-border',
          'focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent/20',
          isDisabled
            ? 'cursor-not-allowed opacity-60'
            : 'cursor-pointer hover:bg-bg-hover transition-colors',
        )}
        onClick={() => {
          if (isDisabled) return;
          setOpen((prev) => !prev);
        }}
        onKeyDown={handleTriggerKeyDown}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
      >
        <span className="flex items-center gap-1.5 truncate">
          {selectedOption?.icon && (
            <AsyncIcon
              icon={selectedOption.icon}
              basePath={basePath}
              className="w-4 h-4 object-contain flex-shrink-0"
            />
          )}
          {selectedOption?.label}
        </span>
        <ChevronDown
          className={clsx('w-4 h-4 text-text-secondary transition-transform', open && 'rotate-180')}
        />
      </button>

      {open && !isDisabled && (
        <div className="absolute z-20 mt-1 w-full rounded-lg border border-border bg-bg-primary shadow-lg overflow-hidden">
          {/* 搜索输入框 */}
          <div className="p-2 border-b border-border">
            <input
              ref={inputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={handleInputKeyDown}
              placeholder={t('optionEditor.searchPlaceholder')}
              className={clsx(
                'w-full px-2.5 py-1.5 text-sm rounded-md border',
                'bg-bg-secondary text-text-primary border-border',
                'focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent/20',
                'placeholder:text-text-muted',
              )}
            />
          </div>

          {/* 选项列表 */}
          <div
            id={listboxId}
            ref={listboxRef}
            className="max-h-52 overflow-y-auto outline-none"
            role="listbox"
            aria-labelledby={triggerId}
          >
            {filteredOptions.length === 0 ? (
              <div className="px-3 py-2 text-sm text-text-muted text-center">
                {t('optionEditor.noMatchingOptions')}
              </div>
            ) : (
              filteredOptions.map((opt, index) => {
                const isSelected = opt.value === value;
                const isActive = index === activeIndex;
                const optionId = `${listboxId}-option-${opt.value}`;
                return (
                  <button
                    key={optionId}
                    id={optionId}
                    type="button"
                    data-index={index}
                    onClick={() => {
                      onChange(opt.value);
                      closeAndFocusTrigger();
                    }}
                    onMouseEnter={() => setActiveIndex(index)}
                    className={clsx(
                      'w-full px-3 py-2 text-left text-sm flex items-center justify-between gap-2',
                      isActive
                        ? 'bg-bg-active text-text-primary'
                        : isSelected
                          ? 'bg-accent/10 text-accent'
                          : 'text-text-primary hover:bg-bg-hover',
                    )}
                    role="option"
                    aria-selected={isSelected}
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      {opt.icon && (
                        <AsyncIcon
                          icon={opt.icon}
                          basePath={basePath}
                          className="w-4 h-4 object-contain flex-shrink-0"
                        />
                      )}
                      {opt.label}
                    </span>
                    {isSelected && <Check className="w-4 h-4 flex-shrink-0" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Switch 网格组件的单个项 */
interface SwitchGridItemData {
  optionKey: string;
  label: string;
  description?: string;
  isChecked: boolean;
}

interface SwitchGridProps {
  instanceId: string;
  taskId: string;
  items: SwitchGridItemData[];
  disabled?: boolean;
}

/** Switch 网格组件：用于显示多个无子选项的 switch */
export function SwitchGrid({ instanceId, taskId, items, disabled = false }: SwitchGridProps) {
  const { setTaskOptionValue } = useAppStore();

  const handleToggle = (optionKey: string, currentValue: boolean, itemDisabled: boolean) => {
    if (disabled || itemDisabled) return;
    setTaskOptionValue(instanceId, taskId, optionKey, {
      type: 'switch',
      value: !currentValue,
    });
  };

  return (
    <div className="grid grid-cols-4 gap-1">
      {items.map((item) => {
        const itemDisabled = disabled;
        return (
          <Tooltip key={item.optionKey} content={item.description}>
            <button
              type="button"
              onClick={() => handleToggle(item.optionKey, item.isChecked, itemDisabled)}
              disabled={itemDisabled}
              className={clsx(
                'px-2 py-1.5 text-xs rounded border transition-colors truncate',
                item.isChecked
                  ? 'bg-accent text-white border-accent'
                  : 'bg-bg-primary text-text-secondary border-border hover:border-accent hover:text-accent',
                itemDisabled && 'opacity-60 cursor-not-allowed',
              )}
              title={item.description || item.label}
            >
              {item.label}
            </button>
          </Tooltip>
        );
      })}
    </div>
  );
}
