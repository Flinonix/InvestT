import * as DocumentPicker from 'expo-document-picker';
import type { JournalStickyDocument, JournalStickyDocumentFormat } from './journalTypes';
import { copyPickedDocumentToJournalPersistent } from './journalDocumentStorage';

const PDF_TYPES = ['application/pdf'];

const WORD_TYPES = [
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];

export async function pickJournalBoardDocument(
  format: JournalStickyDocumentFormat
): Promise<JournalStickyDocument | null> {
  const type = format === 'pdf' ? PDF_TYPES : WORD_TYPES;
  const res = await DocumentPicker.getDocumentAsync({
    type,
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (res.canceled || !res.assets?.[0]) return null;
  const asset = res.assets[0];
  const src = asset.uri;
  const name =
    asset.name?.trim() ||
    (format === 'pdf' ? 'document.pdf' : asset.uri.split('/').pop()?.split('?')[0] || 'document.docx');
  const uri = await copyPickedDocumentToJournalPersistent(src, format);
  if (!uri) return null;
  return {
    uri,
    fileName: name,
    format,
    addedAt: new Date().toISOString(),
  };
}
