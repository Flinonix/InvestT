import type { BoardEdge, BoardEdgeEndpointKind } from './journalTypes';
import { defaultEdgeKind, edgeTouchesEndpoint } from './journalBoardEdge';

/** Второй конец ребра, если один из концов — карта `cardId`. */
export function otherEndpointOfCard(
  e: BoardEdge,
  cardId: string
): { kind: BoardEdgeEndpointKind; id: string } | null {
  const fk = defaultEdgeKind(e.fromKind);
  const tk = defaultEdgeKind(e.toKind);
  if (fk === 'card' && e.fromId === cardId) {
    return { kind: tk, id: e.toId };
  }
  if (tk === 'card' && e.toId === cardId) {
    return { kind: fk, id: e.fromId };
  }
  return null;
}

/**
 * Связи, из‑за которых нужно предупредить перед слиянием карты в папку с `targetCardId`:
 * любая связь перетаскиваемой карты, кроме прямой связи «перетаскиваемый ↔ цель слияния».
 */
export function edgesBlockingFolderMerge(
  edges: BoardEdge[],
  movedCardId: string,
  targetCardId: string
): BoardEdge[] {
  return edges.filter((e) => {
    if (!edgeTouchesEndpoint(e, 'card', movedCardId)) return false;
    const o = otherEndpointOfCard(e, movedCardId);
    if (!o) return false;
    if (o.kind === 'card' && o.id === targetCardId) return false;
    return true;
  });
}

/** Все рёбра, инцидентные карте (для диалога перед слиянием в папку). */
export function edgesTouchingCard(edges: BoardEdge[], cardId: string): BoardEdge[] {
  return edges.filter((e) => edgeTouchesEndpoint(e, 'card', cardId));
}

export function stripEdgesTouchingCard(edges: BoardEdge[], cardId: string): BoardEdge[] {
  return edges.filter((e) => !edgeTouchesEndpoint(e, 'card', cardId));
}

export function edgesTouchingEndpoint(
  edges: BoardEdge[],
  kind: BoardEdgeEndpointKind,
  id: string
): BoardEdge[] {
  return edges.filter((e) => edgeTouchesEndpoint(e, kind, id));
}

/** Связи перетаскиваемого конца, кроме прямой связи с целью слияния (для диалога). */
export function edgesBlockingMixedMerge(
  edges: BoardEdge[],
  movedKind: BoardEdgeEndpointKind,
  movedId: string,
  targetKind: BoardEdgeEndpointKind,
  targetId: string
): BoardEdge[] {
  return edges.filter((e) => {
    if (!edgeTouchesEndpoint(e, movedKind, movedId)) return false;
    const fk = defaultEdgeKind(e.fromKind);
    const tk = defaultEdgeKind(e.toKind);
    if (fk === movedKind && e.fromId === movedId) {
      if (tk === targetKind && e.toId === targetId) return false;
      return true;
    }
    if (tk === movedKind && e.toId === movedId) {
      if (fk === targetKind && e.fromId === targetId) return false;
      return true;
    }
    return false;
  });
}

export function stripEdgesTouchingEndpoint(
  edges: BoardEdge[],
  kind: BoardEdgeEndpointKind,
  id: string
): BoardEdge[] {
  return edges.filter((e) => !edgeTouchesEndpoint(e, kind, id));
}

export function formatMergeEdgeLines(
  blocking: BoardEdge[],
  movedCardId: string,
  label: (kind: BoardEdgeEndpointKind, id: string) => string
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const e of blocking) {
    const o = otherEndpointOfCard(e, movedCardId);
    if (!o) continue;
    const key = `${o.kind}:${o.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(label(o.kind, o.id));
  }
  return out;
}
