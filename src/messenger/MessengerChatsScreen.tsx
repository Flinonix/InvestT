import { Ionicons } from '@expo/vector-icons';
import type { CompositeScreenProps } from '@react-navigation/native';
import type { MaterialTopTabScreenProps } from '@react-navigation/material-top-tabs';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useTheme } from '../context/ThemeContext';
import { useMessenger } from './MessengerContext';
import type { MessengerStackParamList, MessengerTabParamList } from './messengerNavigation';
import { messengerPalette } from './messengerPalette';
import type { MessengerChat } from './messengerTypes';

type Props = CompositeScreenProps<
  MaterialTopTabScreenProps<MessengerTabParamList, 'MessengerTabChats'>,
  NativeStackScreenProps<MessengerStackParamList>
>;

function formatChatTime(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

export function MessengerChatsScreen({ navigation }: Props) {
  const { isDark, tokens, softUi, colors } = useTheme();
  const pal = useMemo(() => messengerPalette(isDark), [isDark]);
  const listBg = softUi ? colors.bg : pal.listBg;
  const searchBg = softUi ? colors.surfaceMuted : pal.searchBg;
  const searchBorder = softUi ? colors.border : pal.searchBorder;
  const searchText = softUi ? colors.text : pal.searchText;
  const searchPh = softUi ? colors.muted : pal.searchPlaceholder;
  const titleC = softUi ? colors.text : pal.title;
  const timeC = softUi ? colors.muted : pal.time;
  const subC = softUi ? colors.muted : pal.subtitle;
  const rowSep = softUi ? colors.divider : pal.rowSeparator;
  const avBg = softUi ? colors.surfaceElevated : pal.searchBg;
  const { ready, chats } = useMessenger();
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();

  const filtered = useMemo(() => {
    if (!q) return chats;
    return chats.filter(
      (c) =>
        c.title.toLowerCase().includes(q) || c.lastMessagePreview.toLowerCase().includes(q)
    );
  }, [chats, q]);

  const renderItem = ({ item }: { item: MessengerChat }) => (
    <Pressable
      onPress={() => navigation.navigate('MessengerChat', { chatId: item.id })}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.85 : 1 }]}
    >
      <View style={[styles.avatar, { backgroundColor: avBg }]}>
        <Text style={styles.avatarEmoji} accessibilityLabel={item.title}>
          {item.avatarEmoji}
        </Text>
      </View>
      <View style={[styles.rowBody, { borderBottomColor: rowSep }]}>
        <View style={styles.rowTop}>
          <Text style={[styles.title, { color: titleC }]} numberOfLines={1}>
            {item.title}
          </Text>
          <Text style={[styles.time, { color: timeC }]}>{formatChatTime(item.lastMessageAt)}</Text>
        </View>
        <View style={styles.rowBottom}>
          <Text style={[styles.preview, { color: subC }]} numberOfLines={1}>
            {item.lastMessagePreview}
          </Text>
          {item.unreadCount > 0 ? (
            <View style={[styles.unread, { backgroundColor: pal.unreadBg }]}>
              <Text style={[styles.unreadText, { color: pal.unreadText }]}>
                {item.unreadCount > 99 ? '99+' : item.unreadCount}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
    </Pressable>
  );

  if (!ready) {
    return (
      <View style={[styles.centered, { backgroundColor: listBg }]}>
        <ActivityIndicator color={softUi ? colors.blue : pal.accent} />
      </View>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: listBg }]}>
      <View style={[styles.searchWrap, { paddingHorizontal: tokens.space.md, paddingBottom: 8 }]}>
        <View
          style={[
            styles.searchInner,
            {
              backgroundColor: searchBg,
              borderColor: searchBorder,
            },
          ]}
        >
          <Ionicons name="search" size={18} color={searchPh} style={{ marginRight: 8 }} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Поиск"
            placeholderTextColor={searchPh}
            style={[styles.searchInput, { color: searchText }]}
            returnKeyType="search"
            accessibilityLabel="Поиск по чатам"
          />
        </View>
      </View>
      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          <Text style={[styles.empty, { color: subC }]}>Ничего не найдено</Text>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  searchWrap: { paddingTop: 6 },
  searchInner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  searchInput: { flex: 1, fontSize: 16, padding: 0 },
  row: { flexDirection: 'row', paddingLeft: 12, paddingRight: 4, minHeight: 72, alignItems: 'center' },
  avatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  avatarEmoji: { fontSize: 26 },
  rowBody: { flex: 1, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 10, paddingRight: 8 },
  rowTop: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  title: { flex: 1, fontSize: 16, fontWeight: '600' },
  time: { fontSize: 13, marginLeft: 8 },
  rowBottom: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  preview: { flex: 1, fontSize: 15 },
  unread: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadText: { fontSize: 12, fontWeight: '700' },
  empty: { textAlign: 'center', marginTop: 48, fontSize: 16 },
});
