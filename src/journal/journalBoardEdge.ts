import type { BoardEdge, BoardEdgeEndpointKind } from './journalTypes';

export function defaultEdgeKind(k: BoardEdgeEndpointKind | undefined): BoardEdgeEndpointKind {
  return k ?? 'card';
}

export function edgeTouchesEndpoint(e: BoardEdge, kind: BoardEdgeEndpointKind, id: string): boolean {
  const fk = defaultEdgeKind(e.fromKind);
  const tk = defaultEdgeKind(e.toKind);
  return (fk === kind && e.fromId === id) || (tk === kind && e.toId === id);
}

/** Канонический ключ неориентированного ребра (для дедупликации). */
export function boardEdgePairKey(e: BoardEdge): string {
  const a = `${defaultEdgeKind(e.fromKind)}:${e.fromId}`;
  const b = `${defaultEdgeKind(e.toKind)}:${e.toId}`;
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

export function boardEdgesAreDuplicate(a: BoardEdge, b: BoardEdge): boolean {
  return boardEdgePairKey(a) === boardEdgePairKey(b);
}

/** Лексикографический порядок концов для стабильного хранения. */
export function normalizeBoardEdgeEndpoints(
  from: { kind: BoardEdgeEndpointKind; id: string },
  to: { kind: BoardEdgeEndpointKind; id: string }
): { fromKind: BoardEdgeEndpointKind; fromId: string; toKind: BoardEdgeEndpointKind; toId: string } {
  const ka = `${from.kind}:${from.id}`;
  const kb = `${to.kind}:${to.id}`;
  if (ka <= kb) {
    return { fromKind: from.kind, fromId: from.id, toKind: to.kind, toId: to.id };
  }
  return { fromKind: to.kind, fromId: to.id, toKind: from.kind, toId: from.id };
}
