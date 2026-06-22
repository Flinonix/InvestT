import type { MessengerChat, MessengerMessage } from './messengerTypes';

export function createMessengerSeed(): {
  chats: MessengerChat[];
  messagesByChatId: Record<string, MessengerMessage[]>;
} {
  const now = Date.now();
  const hour = 3600_000;

  const chats: MessengerChat[] = [
    {
      id: 'c_invest',
      title: 'Клуб инвесторов',
      avatarEmoji: '\u{1F4CA}',
      lastMessageAt: now - hour,
      lastMessagePreview: 'Обсудим отчёт на неделе?',
      unreadCount: 2,
    },
    {
      id: 'c_div',
      title: 'Дивиденды и купоны',
      avatarEmoji: '\u{1F4B0}',
      lastMessageAt: now - hour * 5,
      lastMessagePreview: 'Список выплат обновили в закрепе.',
      unreadCount: 0,
    },
    {
      id: 'c_risk',
      title: 'Риск-менеджмент',
      avatarEmoji: '\u{26A0}\u{FE0F}',
      lastMessageAt: now - hour * 26,
      lastMessagePreview: 'Напоминание: проверьте стопы по портфелю.',
      unreadCount: 1,
    },
  ];

  const messagesByChatId: Record<string, MessengerMessage[]> = {
    c_invest: [
      {
        id: 'm1',
        chatId: 'c_invest',
        text: 'Привет! Как смотришь на сектор IT после отчётов?',
        createdAt: now - hour * 2,
        outgoing: false,
      },
      {
        id: 'm2',
        chatId: 'c_invest',
        text: 'Жду ваших тезисов — скину ссылку на сравнение тикеров.',
        createdAt: now - hour,
        outgoing: false,
      },
    ],
    c_div: [
      {
        id: 'm3',
        chatId: 'c_div',
        text: 'Всем добрый день. В закрепе обновили календарь выплат.',
        createdAt: now - hour * 6,
        outgoing: false,
      },
    ],
    c_risk: [
      {
        id: 'm4',
        chatId: 'c_risk',
        text: 'Не забывайте про лимиты по позициям — рынок волатильный.',
        createdAt: now - hour * 27,
        outgoing: false,
      },
    ],
  };

  return { chats, messagesByChatId };
}
