/** Визуальная тема раздела «Финансы» (нижняя вкладка; мятный акцент, светлый фон). */

export type WalletChrome = {
  bg: string;
  headerBg: string;
  pillBg: string;
  pillBorder: string;
  accent: string;
  accentStrong: string;
  tabInactive: string;
  tabOnBg: string;
  shadow: string;
};

export function getWalletChrome(isDark: boolean): WalletChrome {
  if (isDark) {
    return {
      bg: '#0a1210',
      headerBg: 'rgba(14, 28, 24, 0.88)',
      pillBg: 'rgba(255, 255, 255, 0.06)',
      pillBorder: 'rgba(94, 217, 184, 0.22)',
      accent: '#6EE4C7',
      accentStrong: '#8FF0DA',
      tabInactive: 'rgba(200, 215, 208, 0.55)',
      tabOnBg: 'rgba(110, 228, 199, 0.22)',
      shadow: 'rgba(0, 0, 0, 0.45)',
    };
  }
  return {
    bg: '#EDF7F4',
    headerBg: 'rgba(255, 255, 255, 0.72)',
    pillBg: 'rgba(255, 255, 255, 0.94)',
    pillBorder: 'rgba(34, 168, 132, 0.18)',
    accent: '#1BA87E',
    accentStrong: '#148A68',
    tabInactive: 'rgba(80, 95, 90, 0.65)',
    tabOnBg: 'rgba(27, 168, 126, 0.14)',
    shadow: 'rgba(15, 60, 45, 0.08)',
  };
}
