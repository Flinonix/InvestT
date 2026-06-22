import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { createMessengerSeed } from './messengerSeed';
import type { MessengerChat, MessengerMessage, MessengerPersistedState } from './messengerTypes';

const STORAGE_KEY = '@invest_messenger_state_v1';

function newId(): string {
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

type MessengerCtx = {
  ready: boolean;
  chats: MessengerChat[];
  messagesForChat: (chatId: string) => MessengerMessage[];
  sendMessage: (chatId: string, text: string) => void;
  markChatRead: (chatId: string) => void;
  chatById: (chatId: string) => MessengerChat | undefined;
};

const Ctx = createContext<MessengerCtx | null>(null);

export function MessengerProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [chats, setChats] = useState<MessengerChat[]>([]);
  const [messagesByChatId, setMessagesByChatId] = useState<Record<string, MessengerMessage[]>>({});

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as MessengerPersistedState;
          if (
            parsed &&
            Array.isArray(parsed.chats) &&
            parsed.messagesByChatId &&
            typeof parsed.messagesByChatId === 'object'
          ) {
            if (!cancelled) {
              setChats(parsed.chats);
              setMessagesByChatId(parsed.messagesByChatId);
            }
          } else if (!cancelled) {
            const seed = createMessengerSeed();
            setChats(seed.chats);
            setMessagesByChatId(seed.messagesByChatId);
          }
        } else {
          const seed = createMessengerSeed();
          if (!cancelled) {
            setChats(seed.chats);
            setMessagesByChatId(seed.messagesByChatId);
          }
        }
      } catch {
        const seed = createMessengerSeed();
        if (!cancelled) {
          setChats(seed.chats);
          setMessagesByChatId(seed.messagesByChatId);
        }
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const payload: MessengerPersistedState = { chats, messagesByChatId };
    void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  }, [ready, chats, messagesByChatId]);

  const messagesForChat = useCallback(
    (chatId: string) => messagesByChatId[chatId] ?? [],
    [messagesByChatId]
  );

  const chatById = useCallback((chatId: string) => chats.find((c) => c.id === chatId), [chats]);

  const sendMessage = useCallback((chatId: string, text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const now = Date.now();
    const msg: MessengerMessage = {
      id: newId(),
      chatId,
      text: trimmed,
      createdAt: now,
      outgoing: true,
    };
    setMessagesByChatId((prev) => ({
      ...prev,
      [chatId]: [...(prev[chatId] ?? []), msg],
    }));
    setChats((prev) => {
      const next = prev.map((c) =>
        c.id === chatId
          ? {
              ...c,
              lastMessageAt: now,
                           lastMessagePreview: trimmed.length > 80 ? `${trimmed.slice(0, 80)}…` : trimmed,
            }
          : c
      );
      return [...next].sort((a, b) => b.lastMessageAt - a.lastMessageAt);
    });
  }, []);

  const markChatRead = useCallback((chatId: string) => {
    setChats((prev) => prev.map((c) => (c.id === chatId ? { ...c, unreadCount: 0 } : c)));
  }, []);

  const value = useMemo(
    () => ({
      ready,
      chats,
      messagesForChat,
      sendMessage,
      markChatRead,
      chatById,
    }),
    [ready, chats, messagesForChat, sendMessage, markChatRead, chatById]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useMessenger(): MessengerCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('useMessenger: wrap with MessengerProvider');
  return v;
}
