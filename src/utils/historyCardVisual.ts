import type { ThemeColors } from '../theme/theme';
import type { StockTransaction, Transaction } from '../types';
import { isCashTransaction, isDividendTransaction, isFxConversionTransaction } from '../types';

/** Визуал карточки истории (иконка Ionicons + цвета подложки) */
export type HistoryCardVisual = {
  icon: string;
  iconColor: string;
  boxBg: string;
  boxBorder: string;
};

export function getHistoryCardVisual(item: Transaction, colors: ThemeColors): HistoryCardVisual {
  if (isFxConversionTransaction(item)) {
    return {
      icon: 'swap-horizontal',
      iconColor: colors.blue,
      boxBg: `${colors.blue}22`,
      boxBorder: `${colors.blue}55`,
    };
  }
  if (isCashTransaction(item)) {
    const isWallet = item.cardId.startsWith('cw-');
    if (isWallet) {
      return {
        icon: 'wallet-outline',
        iconColor: '#38bdf8',
        boxBg: 'rgba(56,189,248,0.15)',
        boxBorder: 'rgba(56,189,248,0.35)',
      };
    }
    if (item.op === 'deposit') {
      return {
        icon: 'arrow-down-circle',
        iconColor: colors.green,
        boxBg: `${colors.green}22`,
        boxBorder: `${colors.green}50`,
      };
    }
    if (item.status === 'pending') {
      return {
        icon: 'time-outline',
        iconColor: '#d97706',
        boxBg: 'rgba(217,119,6,0.15)',
        boxBorder: 'rgba(217,119,6,0.35)',
      };
    }
    if (item.status === 'failed') {
      return {
        icon: 'close-circle-outline',
        iconColor: colors.red,
        boxBg: `${colors.red}18`,
        boxBorder: `${colors.red}45`,
      };
    }
    if (item.status === 'cancelled') {
      return {
        icon: 'ban-outline',
        iconColor: colors.muted,
        boxBg: colors.bg,
        boxBorder: colors.border,
      };
    }
    return {
      icon: 'arrow-up-circle',
      iconColor: colors.red,
      boxBg: `${colors.red}18`,
      boxBorder: `${colors.red}40`,
    };
  }
  if (isDividendTransaction(item)) {
    return {
      icon: 'gift-outline',
      iconColor: '#ca8a04',
      boxBg: 'rgba(202,138,4,0.18)',
      boxBorder: 'rgba(202,138,4,0.4)',
    };
  }
  const st = item as StockTransaction;
  if (st.market === 'bonds') {
    return {
      icon: 'document-text-outline',
      iconColor: '#0d9488',
      boxBg: 'rgba(13,148,136,0.16)',
      boxBorder: 'rgba(13,148,136,0.38)',
    };
  }
  if (st.market === 'futures') {
    return {
      icon: 'flash-outline',
      iconColor: '#ea580c',
      boxBg: 'rgba(234,88,12,0.14)',
      boxBorder: 'rgba(234,88,12,0.38)',
    };
  }
  if (st.market === 'funds') {
    return {
      icon: 'albums-outline',
      iconColor: '#6366f1',
      boxBg: 'rgba(99,102,241,0.16)',
      boxBorder: 'rgba(99,102,241,0.4)',
    };
  }
  if (st.market === 'crypto') {
    return {
      icon: 'logo-bitcoin',
      iconColor: '#f7931a',
      boxBg: 'rgba(247,147,26,0.18)',
      boxBorder: 'rgba(247,147,26,0.4)',
    };
  }
  if (st.side === 'buy') {
    return {
      icon: 'trending-up',
      iconColor: colors.green,
      boxBg: `${colors.green}22`,
      boxBorder: `${colors.green}50`,
    };
  }
  return {
    icon: 'trending-down',
    iconColor: colors.red,
    boxBg: `${colors.red}18`,
    boxBorder: `${colors.red}45`,
  };
}
