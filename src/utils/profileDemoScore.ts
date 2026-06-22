/**
 * Демо-очки рейтинга (как на экране профиля): портфель, сделки, диверсификация, накопления.
 * Используется для контекста ИИ-тренера без дублирования логики в UI.
 */
export function computeDemoUserScore(input: {
  totalEquity: number;
  transactionCount: number;
  holdingsCount: number;
  openSavingsCount: number;
}): number {
  const equity = Math.max(0, input.totalEquity);
  const equityPoints = Math.min(500, Math.floor(equity / 10_000) * 15);
  const tradePoints = Math.min(220, input.transactionCount * 2);
  const diversificationPoints = Math.min(180, input.holdingsCount * 18);
  const savingsPoints = Math.min(150, input.openSavingsCount * 30);
  return equityPoints + tradePoints + diversificationPoints + savingsPoints;
}
