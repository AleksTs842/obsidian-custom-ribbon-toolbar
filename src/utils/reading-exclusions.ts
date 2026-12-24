import type { App, EventRef, TFile } from 'obsidian';
import { normalizePath } from 'obsidian';

export const CUSTOM_RIBBON_TOOLBAR_PROPERTY = 'custom-ribbon-toolbar';

/** Normalize a vault-relative folder path. Returns an empty string for invalid values. */
export function normalizeExcludedFolder(input: string): string {
  const value = input.trim();
  if (!value) return '';
  const path = normalizePath(value);
  if (!path || path === '/' || path === '.' || path.split('/').some(part => part === '..')) return '';
  return path;
}

export function isPathInExcludedFolder(
  filePath: string,
  folders: readonly string[],
): boolean {
  if (!filePath) return false;
  const path = normalizePath(filePath);

  return folders.some(raw => {
    const folder = normalizeExcludedFolder(raw);
    if (!folder) return false;
    return path === folder || path.startsWith(`${folder}/`);
  });
}

function isExclusionValue(value: unknown): boolean {
  return value === false
    || (typeof value === 'string' && value.trim().toLowerCase() === 'false');
}

/** Whether the note itself carries the opt-out property. */
export function isNoteExcluded(app: App, file: TFile | null | undefined): boolean {
  if (!file) return false;
  try {
    const value: unknown = app.metadataCache.getFileCache(file)?.frontmatter?.[CUSTOM_RIBBON_TOOLBAR_PROPERTY];
    return isExclusionValue(value);
  } catch {
    return false;
  }
}

/** Folder exclusions take priority over the per-note property. */
export function isReadingBarExcluded(
  app: App,
  folders: readonly string[],
  file: TFile | null | undefined,
): boolean {
  if (!file) return false;
  return isPathInExcludedFolder(file.path, folders) || isNoteExcluded(app, file);
}

export function listExcludedNotes(app: App): TFile[] {
  try {
    const files = typeof app.vault?.getMarkdownFiles === 'function'
      ? app.vault.getMarkdownFiles()
      : [];
    return files
      .filter(file => isNoteExcluded(app, file))
      .sort((a, b) => a.path.localeCompare(b.path));
  } catch {
    return [];
  }
}

/** Set or remove the plugin's opt-out property on a Markdown note. */
export async function setNoteExclusion(
  app: App,
  file: TFile,
  excluded: boolean,
): Promise<void> {
  if (!app.fileManager || typeof app.fileManager.processFrontMatter !== 'function') {
    throw new Error('File manager is unavailable');
  }

  await app.fileManager.processFrontMatter(file, (frontmatter: Record<string, unknown>) => {
    if (excluded) frontmatter[CUSTOM_RIBBON_TOOLBAR_PROPERTY] = false;
    else delete frontmatter[CUSTOM_RIBBON_TOOLBAR_PROPERTY];
  });
}

/** Toggle the plugin's opt-out property using the frontmatter being updated. */
export async function toggleNoteExclusion(app: App, file: TFile): Promise<boolean> {
  if (!app.fileManager || typeof app.fileManager.processFrontMatter !== 'function') {
    throw new Error('File manager is unavailable');
  }

  let nextExcluded = false;
  await app.fileManager.processFrontMatter(file, (frontmatter: Record<string, unknown>) => {
    const wasExcluded = isExclusionValue(frontmatter[CUSTOM_RIBBON_TOOLBAR_PROPERTY]);
    nextExcluded = !wasExcluded;
    if (nextExcluded) frontmatter[CUSTOM_RIBBON_TOOLBAR_PROPERTY] = false;
    else delete frontmatter[CUSTOM_RIBBON_TOOLBAR_PROPERTY];
  });
  return nextExcluded;
}

/** Wait until the metadata cache sees a write, with a short fallback timeout. */
export function waitForMetadata(app: App, file: TFile, timeoutMs = 300): Promise<void> {
  return new Promise(resolve => {
    let settled = false;
    let timer = 0;
    let ref: EventRef | null = null;

    const finish = (): void => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (ref) app.metadataCache.offref(ref);
      resolve();
    };

    timer = window.setTimeout(finish, timeoutMs);
    ref = app.metadataCache.on('changed', changed => {
      if (changed.path === file.path) finish();
    });
  });
}

/** Update configured folder paths after a vault rename. */
export function renameExcludedFolder(
  folders: readonly string[],
  oldPath: string,
  newPath: string,
): string[] | null {
  const oldFolder = normalizeExcludedFolder(oldPath);
  const newFolder = normalizeExcludedFolder(newPath);
  if (!oldFolder || !newFolder || oldFolder === newFolder) return null;

  let changed = false;
  const next: string[] = [];
  for (const raw of folders) {
    const folder = normalizeExcludedFolder(raw);
    if (!folder) continue;

    let value = folder;
    if (folder === oldFolder) {
      value = newFolder;
      changed = true;
    } else if (folder.startsWith(`${oldFolder}/`)) {
      value = normalizePath(`${newFolder}/${folder.slice(oldFolder.length + 1)}`);
      changed = true;
    }
    if (!next.includes(value)) next.push(value);
  }

  return changed ? next : null;
}
