/** Три основных раздела мессенджера: свайп и нижний таб-бар. */
export type MessengerTabParamList = {
  MessengerTabChats: undefined;
  MessengerTabFeed: undefined;
  MessengerTabPeople: undefined;
};

export type MessengerStackParamList = {
  /** Контейнер с табами и горизонтальными свайпами */
  MessengerMain: undefined;
  MessengerChat: { chatId: string };
};
