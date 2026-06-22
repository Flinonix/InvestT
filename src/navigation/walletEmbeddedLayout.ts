import type { EdgeInsets } from 'react-native-safe-area-context';
import { WALLET_TAB_BAR_BODY } from './WalletTabBar';

/** Верхний отступ контента скролла в кошельке: под вырез + ряд пилюль (без отдельной цветной полосы сцены). */
export function walletEmbeddedScrollPaddingTop(insets: Pick<EdgeInsets, 'top'>) {
  return Math.max(insets.top, 12) + WALLET_TAB_BAR_BODY;
}
