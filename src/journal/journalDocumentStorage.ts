import * as Print from 'expo-print';
import * as FileSystem from 'expo-file-system/legacy';
import type { JournalStickyDocument, JournalStickyDocumentFormat } from './journalTypes';
import { buildEmptyJournalWordHtml, sanitizeJournalWordBaseName } from './journalWordDocument';

const JOURNAL_DOC_DIR = 'journal-documents';

function journalDocumentsDir(): string | null {
  const base = FileSystem.documentDirectory;
  if (!base) return null;
  return `${base}${JOURNAL_DOC_DIR}/`;
}

function extensionForFormat(format: JournalStickyDocumentFormat, sourceUri: string): string {
  if (format === 'pdf') return 'pdf';
  const raw = sourceUri.split('.').pop()?.split('?')[0]?.toLowerCase() || 'docx';
  if (raw === 'doc' || raw === 'docx') return raw;
  return 'docx';
}

/** Копирует выбранный документ в постоянный каталог приложения. */
export async function copyPickedDocumentToJournalPersistent(
  sourceUri: string,
  format: JournalStickyDocumentFormat
): Promise<string | null> {
  const dir = journalDocumentsDir();
  if (!dir) return null;
  try {
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  } catch {
    // ignore
  }
  const ext = extensionForFormat(format, sourceUri);
  const dest = `${dir}doc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  try {
    await FileSystem.copyAsync({ from: sourceUri, to: dest });
    return dest;
  } catch {
    return null;
  }
}

export async function copyJournalDocumentFile(
  sourceUri: string,
  format: JournalStickyDocumentFormat
): Promise<string | null> {
  return copyPickedDocumentToJournalPersistent(sourceUri, format);
}

export async function deleteJournalDocumentFile(uri: string): Promise<void> {
  if (!uri.startsWith('file')) return;
  try {
    await FileSystem.deleteAsync(uri, { idempotent: true });
  } catch {
    // ignore
  }
}

const EMPTY_PDF_HTML = `<!DOCTYPE html><html><head><meta charset="utf-8"/><style>
body{font-family:system-ui,-apple-system,Segoe UI,sans-serif;padding:40px 48px;color:#1a1a1a;line-height:1.5;margin:0;}
h1{font-size:22px;font-weight:700;margin:0 0 24px;}
p{min-height:1.4em;font-size:15px;}
</style></head><body><h1>Новый документ</h1><p>&nbsp;</p></body></html>`;

/** Пустой PDF через печать HTML (одна страница). */
export async function createEmptyJournalPdfDocument(): Promise<JournalStickyDocument | null> {
  const dir = journalDocumentsDir();
  if (!dir) return null;
  try {
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  } catch {
    // ignore
  }
  let tmp: string;
  try {
    const res = await Print.printToFileAsync({ html: EMPTY_PDF_HTML });
    tmp = res.uri;
  } catch {
    return null;
  }
  const dest = `${dir}doc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.pdf`;
  try {
    await FileSystem.copyAsync({ from: tmp, to: dest });
    await FileSystem.deleteAsync(tmp, { idempotent: true });
  } catch {
    return null;
  }
  return {
    uri: dest,
    fileName: 'Новый документ.pdf',
    format: 'pdf',
    addedAt: new Date().toISOString(),
  };
}

/** Пустой Word-совместимый файл (HTML как .doc, как в экспорте стикеров). */
export async function createEmptyJournalWordDocument(displayTitle?: string): Promise<JournalStickyDocument | null> {
  const dir = journalDocumentsDir();
  if (!dir) return null;
  try {
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  } catch {
    // ignore
  }
  const base = sanitizeJournalWordBaseName(displayTitle ?? 'Новый документ');
  const fileName = base.toLowerCase().endsWith('.doc') ? base : `${base}.doc`;
  const titleLine = base.replace(/\.doc$/i, '');
  const html = buildEmptyJournalWordHtml(titleLine);
  const dest = `${dir}doc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.doc`;
  try {
    await FileSystem.writeAsStringAsync(dest, html, { encoding: 'utf8' });
  } catch {
    return null;
  }
  return {
    uri: dest,
    fileName,
    format: 'word',
    addedAt: new Date().toISOString(),
  };
}
