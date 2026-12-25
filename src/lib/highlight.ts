const swiped = new Set<string>();
let swipeQuery = '';

export function highlightHtml(text: string, query: string): string {
  const q = query.trim().replace(/^"|"$/g, '');
  if (!q) return escapeHtml(text);
  if (q !== swipeQuery && !q.startsWith(swipeQuery) && !swipeQuery.startsWith(q)) swiped.clear();
  swipeQuery = q;
  const lower = text.toLowerCase();
  const needle = q.toLowerCase();
  const i = lower.indexOf(needle);
  if (i < 0) return escapeHtml(text);
  const key = `${text}|${i}`;
  const again = swiped.has(key);
  swiped.add(key);
  return (
    escapeHtml(text.slice(0, i)) +
    `<mark${again ? ' class="still"' : ''}>` +
    escapeHtml(text.slice(i, i + q.length)) +
    '</mark>' +
    escapeHtml(text.slice(i + q.length))
  );
}

export function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export function kindIcon(kind: string) {
  if (kind === 'spoken' || kind === 's') return 's';
  if (kind === 'image' || kind === 'i' || kind === 'im') return 'im';
  return 't';
}

export function kindClass(kind: string) {
  if (kind === 'spoken' || kind === 's') return 'k-s';
  if (kind === 'image' || kind === 'i' || kind === 'im') return 'k-i';
  return 'k-t';
}

export function kindLabel(kind: string) {
  if (kind === 'spoken' || kind === 's') return 'Spoken';
  if (kind === 'image' || kind === 'i' || kind === 'im') return 'Image';
  return 'On screen';
}
