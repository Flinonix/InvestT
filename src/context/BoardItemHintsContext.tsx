import React, { createContext, useContext } from 'react';

const BoardItemHintsContext = createContext(true);

export function BoardItemHintsProvider({
  value,
  children,
}: {
  value: boolean;
  children: React.ReactNode;
}) {
  return <BoardItemHintsContext.Provider value={value}>{children}</BoardItemHintsContext.Provider>;
}

/** Подсказки-жесты под стикерами, таблицами, формулами, графиками и виджетами на доске. */
export function useBoardItemHintsVisible(): boolean {
  return useContext(BoardItemHintsContext);
}
