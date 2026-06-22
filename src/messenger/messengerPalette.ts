/** Палитра в духе Telegram (локально для мессенджера, не ломает общую тему приложения). */
export type MessengerPalette = {
  listHeaderBg: string;
  listBg: string;
  rowSeparator: string;
  searchBg: string;
  searchBorder: string;
  searchText: string;
  searchPlaceholder: string;
  title: string;
  subtitle: string;
  time: string;
  unreadBg: string;
  unreadText: string;
  chatWallpaper: string;
  bubbleIncoming: string;
  bubbleOutgoing: string;
  bubbleIncomingText: string;
  bubbleOutgoingText: string;
  metaTimeIncoming: string;
  metaTimeOutgoing: string;
  inputBarBg: string;
  inputFieldBg: string;
  inputBorder: string;
  inputText: string;
  accent: string;
  sendDisabled: string;
};

export function messengerPalette(isDark: boolean): MessengerPalette {
  if (isDark) {
    return {
      listHeaderBg: '#212121',
      listBg: '#212121',
      rowSeparator: 'rgba(255,255,255,0.07)',
      searchBg: '#2c2c2c',
      searchBorder: 'rgba(255,255,255,0.08)',
      searchText: '#e8e8e8',
      searchPlaceholder: '#8e8e93',
      title: '#ffffff',
      subtitle: '#8e8e93',
      time: '#8e8e93',
      unreadBg: '#3390ec',
      unreadText: '#ffffff',
      chatWallpaper: '#0e1621',
      bubbleIncoming: '#182533',
      bubbleOutgoing: '#2b5278',
      bubbleIncomingText: '#e4ecf2',
      bubbleOutgoingText: '#ffffff',
      metaTimeIncoming: 'rgba(228,236,242,0.55)',
      metaTimeOutgoing: 'rgba(255,255,255,0.65)',
      inputBarBg: '#17212b',
      inputFieldBg: '#0f1419',
      inputBorder: 'rgba(255,255,255,0.08)',
      inputText: '#e8e8e8',
      accent: '#3390ec',
      sendDisabled: '#5c6b7a',
    };
  }
  return {
    listHeaderBg: '#ffffff',
    listBg: '#ffffff',
    rowSeparator: 'rgba(0,0,0,0.06)',
    searchBg: '#f4f4f5',
    searchBorder: 'rgba(0,0,0,0.06)',
    searchText: '#000000',
    searchPlaceholder: '#8e8e93',
    title: '#000000',
    subtitle: '#8e8e93',
    time: '#8e8e93',
    unreadBg: '#3390ec',
    unreadText: '#ffffff',
    chatWallpaper: '#90a0a8',
    bubbleIncoming: '#ffffff',
    bubbleOutgoing: '#effdde',
    bubbleIncomingText: '#000000',
    bubbleOutgoingText: '#000000',
    metaTimeIncoming: 'rgba(0,0,0,0.45)',
    metaTimeOutgoing: 'rgba(0,0,0,0.45)',
    inputBarBg: '#f0f0f0',
    inputFieldBg: '#ffffff',
    inputBorder: 'rgba(0,0,0,0.08)',
    inputText: '#000000',
    accent: '#3390ec',
    sendDisabled: '#a8b0b8',
  };
}
