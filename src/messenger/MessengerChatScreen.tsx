import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../context/ThemeContext';
import { useMessenger } from './MessengerContext';
import type { MessengerStackParamList } from './messengerNavigation';
import { messengerPalette } from './messengerPalette';
import type { MessengerMessage } from './messengerTypes';

type Props = NativeStackScreenProps<MessengerStackParamList, 'MessengerChat'>;

function formatMsgTime(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

export function MessengerChatScreen({ route, navigation }: Props) {
  const { chatId } = route.params;
  const insets = useSafeAreaInsets();
  const { isDark, tokens } = useTheme();
  const pal = useMemo(() => messengerPalette(isDark), [isDark]);
  const { messagesForChat, sendMessage, chatById, markChatRead } = useMessenger();
  const listRef = useRef<FlatList<MessengerMessage>>(null);
  const [draft, setDraft] = useState('');

  const chat = chatById(chatId);
  const messages = messagesForChat(chatId);

  useEffect(() => {
    navigation.setOptions({
      title: chat?.title ?? 'Чат',
      headerStyle: { backgroundColor: pal.listHeaderBg },
      headerTintColor: pal.accent,
      headerTitleStyle: { color: pal.title, fontWeight: '700' },
    });
  }, [navigation, chat?.title, pal.listHeaderBg, pal.accent, pal.title]);

  useEffect(() => {
    markChatRead(chatId);
  }, [chatId, markChatRead]);

  useEffect(() => {
    requestAnimationFrame(() => {
      listRef.current?.scrollToEnd({ animated: false });
    });
  }, [messages.length]);

  const onSend = () => {
    sendMessage(chatId, draft);
    setDraft('');
  };

  const renderBubble = ({ item }: { item: MessengerMessage }) => {
    const outgoing = item.outgoing;
    return (
      <View
        style={[
          styles.bubbleRow,
          outgoing ? styles.bubbleRowOut : styles.bubbleRowIn,
        ]}
      >
        <View
          style={[
            styles.bubble,
            outgoing
              ? { backgroundColor: pal.bubbleOutgoing }
              : { backgroundColor: pal.bubbleIncoming },
          ]}
        >
          <Text
            style={[
              styles.bubbleText,
              { color: outgoing ? pal.bubbleOutgoingText : pal.bubbleIncomingText },
            ]}
          >
            {item.text}
          </Text>
          <Text
            style={[
              styles.bubbleMeta,
              { color: outgoing ? pal.metaTimeOutgoing : pal.metaTimeIncoming },
            ]}
          >
            {formatMsgTime(item.createdAt)}
          </Text>
        </View>
      </View>
    );
  };

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: pal.chatWallpaper }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 88 : 0}
    >
      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(m) => m.id}
        renderItem={renderBubble}
        contentContainerStyle={styles.listContent}
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
        ListHeaderComponent={<View style={{ height: 8 }} />}
      />
      <View
        style={[
          styles.inputBar,
          {
            backgroundColor: pal.inputBarBg,
            borderTopColor: pal.inputBorder,
            paddingBottom: Math.max(insets.bottom, 8),
            paddingHorizontal: tokens.space.sm,
          },
        ]}
      >
        <Pressable
          style={[styles.iconBtn, { opacity: 0.5 }]}
          accessibilityLabel="Вложение (скоро)"
          disabled
        >
          <Ionicons name="attach-outline" size={26} color={pal.subtitle} />
        </Pressable>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder="Сообщение"
          placeholderTextColor={pal.searchPlaceholder}
          style={[
            styles.input,
            {
              backgroundColor: pal.inputFieldBg,
              borderColor: pal.inputBorder,
              color: pal.inputText,
            },
          ]}
          multiline
          maxLength={4096}
          accessibilityLabel="Текст сообщения"
        />
        <Pressable
          onPress={onSend}
          disabled={!draft.trim()}
          style={styles.sendBtn}
          accessibilityLabel="Отправить"
        >
          <Ionicons
            name="send"
            size={22}
            color={draft.trim() ? pal.accent : pal.sendDisabled}
          />
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  listContent: { paddingHorizontal: 10, paddingBottom: 8 },
  bubbleRow: { marginBottom: 6, flexDirection: 'row' },
  bubbleRowIn: { justifyContent: 'flex-start' },
  bubbleRowOut: { justifyContent: 'flex-end' },
  bubble: {
    maxWidth: '78%',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 6,
  },
  bubbleText: { fontSize: 16, lineHeight: 21 },
  bubbleMeta: { fontSize: 11, alignSelf: 'flex-end', marginTop: 4 },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
    gap: 6,
  },
  iconBtn: { padding: 6, marginBottom: 4 },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 120,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 16,
  },
  sendBtn: { padding: 8, marginBottom: 2 },
});
