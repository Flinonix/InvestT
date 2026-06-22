export type MessengerChat = {
  id: string;
  title: string;
  avatarEmoji: string;
  lastMessageAt: number;
  lastMessagePreview: string;
  unreadCount: number;
};

export type MessengerMessage = {
  id: string;
  chatId: string;
  text: string;
  createdAt: number;
  outgoing: boolean;
};

export type MessengerPersistedState = {
  chats: MessengerChat[];
  messagesByChatId: Record<string, MessengerMessage[]>;
};
