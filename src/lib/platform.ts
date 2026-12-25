export function isMacOS(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
}

export function isWindows(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Win/i.test(navigator.platform || navigator.userAgent);
}

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function modKey(): string {
  return isMacOS() ? '⌘' : 'Ctrl';
}

export function defaultQuickShortcut(): string {
  return isMacOS() ? '⌘ + Shift + Space' : 'Ctrl + Shift + Space';
}

export function revealLabel(): string {
  return isMacOS() ? 'Show in Finder' : 'Show in folder';
}

export function startupLabel(): string {
  if (isMacOS()) return 'Open at login';
  if (isWindows()) return 'Start with Windows';
  return 'Open at login';
}

export function backgroundAreaLabel(): string {
  return isMacOS() ? 'menu bar' : 'system tray';
}

export function formatTimeMs(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb < 1024) {
    return `${mb >= 10 ? Math.round(mb) : mb.toFixed(1)} MB`;
  }
  return `${(mb / 1024).toFixed(2)} GB`;
}

export function formatEta(seconds: number | null): string | null {
  if (seconds === null || !Number.isFinite(seconds) || seconds <= 0) return null;
  if (seconds < 60) return 'Less than a minute left';
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `About ${mins} ${mins === 1 ? 'minute' : 'minutes'} left`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem ? `About ${hrs} hr ${rem} min left` : `About ${hrs} hr left`;
}

export interface HighlightParts {
  pre: string;
  hit: string;
  post: string;
}

/** Accent- and case-insensitive substring highlight splitter */
export function splitHighlight(text: string, query: string): HighlightParts {
  const trimmed = query.trim().replace(/^["']|["']$/g, '');
  if (!trimmed) return { pre: text, hit: '', post: '' };

  const normalize = (s: string) =>
    s
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase();

  const tokens = trimmed
    .split(/\s+/)
    .filter((t) => t.length > 0)
    .map(normalize);

  const normText = normalize(text);
  for (const token of tokens) {
    const idx = normText.indexOf(token);
    if (idx >= 0) {
      return {
        pre: text.slice(0, idx),
        hit: text.slice(idx, idx + token.length),
        post: text.slice(idx + token.length),
      };
    }
  }
  return { pre: text, hit: '', post: '' };
}

export function humanizeErrorCode(code: string | null): string {
  switch (code) {
    case 'UNSUPPORTED_FORMAT':
      return "Can't read this format";
    case 'WORKER_CRASHED':
      return 'Helper stopped';
    case 'DISK_FULL':
      return 'Disk is full';
    case 'ACCESS_REFUSED':
      return 'Permission refused';
    case 'FILE_MISSING':
      return 'File moved or missing';
    case 'CORRUPT_MEDIA':
      return 'File appears damaged';
    default:
      return code ? 'Could not process' : 'Failed';
  }
}
