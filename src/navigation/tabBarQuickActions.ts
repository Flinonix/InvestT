import type { TabName } from './TabPagerContext';

export type TabQuickActionId =
  | 'analytics'
  | 'portfolioHealth'
  | 'advisor'
  | 'news'
  | 'strategy'
  | 'compareMoex'
  | 'journal'
  | 'settings';

export type TabQuickActionDef = {
  id: TabQuickActionId;
  label: string;
  /** Имя иконки Ionicons */
  icon: string;
};

export const TAB_QUICK_ACTIONS: Record<TabName, TabQuickActionDef[]> = {
  Finances: [
    { id: 'analytics', label: 'Аналитика', icon: 'bar-chart-outline' },
    { id: 'portfolioHealth', label: 'Здоровье портфеля', icon: 'heart-outline' },
    { id: 'advisor', label: 'ИИ-тренер', icon: 'sparkles' },
  ],
  Instruments: [
    { id: 'news', label: 'Новости', icon: 'newspaper-outline' },
    { id: 'strategy', label: 'Стратегия', icon: 'rocket-outline' },
    { id: 'compareMoex', label: 'Сравнение MOEX', icon: 'git-compare-outline' },
  ],
  Wallet: [
    { id: 'journal', label: 'Ежедневник', icon: 'book-outline' },
    { id: 'settings', label: 'Настройки', icon: 'settings-outline' },
  ],
  Profile: [
    { id: 'settings', label: 'Настройки', icon: 'settings-outline' },
    { id: 'analytics', label: 'Аналитика', icon: 'bar-chart-outline' },
    { id: 'portfolioHealth', label: 'Здоровье', icon: 'heart-outline' },
  ],
};

export type TabAnchorRect = { pageX: number; pageY: number; width: number; height: number };
