import type { BoardCard, JournalNote, StickyEmbedItem, StickyEmbedPayload } from './journalTypes';

export function cloneStickyEmbedPayload(e: StickyEmbedPayload): StickyEmbedPayload {
  if (e.kind === 'table' && e.table) {
    return {
      kind: 'table',
      table: {
        headers: [...e.table.headers],
        rows: e.table.rows.map((r) => [...r]),
      },
    };
  }
  if (e.kind === 'probability' && e.probability) {
    return {
      kind: 'probability',
      probability: {
        presetId: e.probability.presetId,
        fields: { ...e.probability.fields },
      },
    };
  }
  return { ...e };
}

export function newStickyEmbedId(): string {
  return `emb-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Вложения стикера: массив или одно legacy-поле stickyEmbed. */
export function getCardEmbeds(card: BoardCard): StickyEmbedItem[] {
  if (card.stickyEmbeds && card.stickyEmbeds.length > 0) return card.stickyEmbeds;
  if (card.stickyEmbed) return [{ id: newStickyEmbedId(), payload: card.stickyEmbed }];
  return [];
}

export function getNoteEmbeds(note: JournalNote): StickyEmbedItem[] {
  if (note.stickyEmbeds && note.stickyEmbeds.length > 0) return note.stickyEmbeds;
  if (note.stickyEmbed) return [{ id: newStickyEmbedId(), payload: note.stickyEmbed }];
  return [];
}

export function cloneStickyEmbedItems(items: readonly StickyEmbedItem[]): StickyEmbedItem[] {
  return items.map((it) => ({
    id: newStickyEmbedId(),
    payload: cloneStickyEmbedPayload(it.payload),
  }));
}

export function appendEmbedPayload(items: StickyEmbedItem[], payload: StickyEmbedPayload): StickyEmbedItem[] {
  return [...items, { id: newStickyEmbedId(), payload }];
}

export function removeEmbedById(items: readonly StickyEmbedItem[], id: string): StickyEmbedItem[] {
  return items.filter((it) => it.id !== id);
}

/** Сохранить на карточке массив вложений и при одном элементе продублировать legacy `stickyEmbed`. */
export function cardWithStickyEmbeds(card: BoardCard, items: StickyEmbedItem[]): BoardCard {
  if (items.length === 0) {
    const { stickyEmbed: _a, stickyEmbeds: _b, ...rest } = card;
    return { ...rest };
  }
  return {
    ...card,
    stickyEmbeds: items,
    ...(items.length === 1 ? { stickyEmbed: items[0]!.payload } : { stickyEmbed: undefined }),
  };
}

export function mapCardEmbeds(card: BoardCard, fn: (it: StickyEmbedItem) => StickyEmbedItem): BoardCard {
  return cardWithStickyEmbeds(
    card,
    getCardEmbeds(card).map(fn)
  );
}

export function updateCardEmbedPayload(
  card: BoardCard,
  embedId: string,
  fn: (p: StickyEmbedPayload) => StickyEmbedPayload
): BoardCard {
  return mapCardEmbeds(card, (it) => (it.id === embedId ? { ...it, payload: fn(it.payload) } : it));
}

export function patchEmbedPayload(
  items: readonly StickyEmbedItem[],
  id: string,
  next: StickyEmbedPayload
): StickyEmbedItem[] {
  return items.map((it) => (it.id === id ? { ...it, payload: next } : it));
}

/** При открытии редактора: зафиксировать id для legacy `stickyEmbed`, чтобы правки не терялись. */
export function ensureStableStickyEmbeds(card: BoardCard): BoardCard {
  if (card.stickyEmbeds && card.stickyEmbeds.length > 0) return card;
  if (card.stickyEmbed) {
    const id = newStickyEmbedId();
    return {
      ...card,
      stickyEmbeds: [{ id, payload: card.stickyEmbed }],
      stickyEmbed: card.stickyEmbed,
    };
  }
  return card;
}
