import * as FileSystem from 'expo-file-system/legacy';

export function sanitizeJournalWordBaseName(name: string): string {
  const s = name
    .replace(/[/\\?%*:|"<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return 'Новый документ';
  return s.slice(0, 120);
}

/** Экранирует текст для вставки в HTML (заголовок пустого документа). */
function escapeHtmlText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** HTML-тело пустого .doc (как в экспорте стикеров). */
export function buildEmptyJournalWordHtml(displayTitle: string): string {
  const title = escapeHtmlText(displayTitle);
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/></head>
<body style="font-family:Segoe UI,system-ui,sans-serif;padding:36px 44px;margin:0;color:#1a1a1a;">
<h2 style="font-size:20px;margin:0 0 20px;">${title}</h2><p><br/></p></body></html>`;
}

export function extractBodyInnerFromJournalWordHtml(full: string): string {
  const m = full.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  return (m ? m[1] : full).trim();
}

export function wrapBodyAsJournalWordFile(bodyInner: string): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/></head>
<body style="font-family:Segoe UI,system-ui,sans-serif;padding:36px 44px;margin:0;color:#1a1a1a;font-size:16px;line-height:1.55;">${bodyInner}</body></html>`;
}

export type JournalWordFileProbe = 'html-doc' | 'docx' | 'binary-doc' | 'read-error';

export async function probeJournalWordFile(uri: string): Promise<JournalWordFileProbe> {
  try {
    const headB64 = await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.Base64,
      length: 4,
      position: 0,
    });
    const headBin = globalThis.atob(headB64);
    if (headBin.length >= 2 && headBin.charCodeAt(0) === 0x50 && headBin.charCodeAt(1) === 0x4b) {
      return 'docx';
    }
    if (
      headBin.length >= 4 &&
      headBin.charCodeAt(0) === 0xd0 &&
      headBin.charCodeAt(1) === 0xcf &&
      headBin.charCodeAt(2) === 0x11 &&
      headBin.charCodeAt(3) === 0xe0
    ) {
      return 'binary-doc';
    }
    const utf8 = await FileSystem.readAsStringAsync(uri, { encoding: 'utf8' });
    const t = utf8.trimStart();
    if (
      t.startsWith('<!DOCTYPE') ||
      t.startsWith('<!doctype') ||
      t.startsWith('<html') ||
      t.startsWith('<HTML') ||
      t.startsWith('<?xml') ||
      /<body[\s>]/i.test(t)
    ) {
      return 'html-doc';
    }
    return 'binary-doc';
  } catch {
    return 'read-error';
  }
}
