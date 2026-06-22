import type { CompositeNavigationProp } from '@react-navigation/native';
import { useNavigation } from '@react-navigation/native';
import type { DrawerNavigationProp } from '@react-navigation/drawer';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as Haptics from 'expo-haptics';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import {
  JournalTextActionSheet,
  type JournalTextMenuTarget,
} from '../components/JournalTextActionSheet';
import { appendCardToActiveBoard } from '../journal/journalTypes';
import { createBoardCardFromFreeText, createJournalNoteFromFreeText } from '../journal/instrumentJournal';
import { loadJournal, saveJournal, setJournalOpenTabPreference } from '../journal/journalStorage';
import type { MainDrawerParamList, RootStackParamList } from '../navigation/RootNavigator';

export type { JournalTextMenuTarget };

type Nav = CompositeNavigationProp<
  DrawerNavigationProp<MainDrawerParamList>,
  NativeStackNavigationProp<RootStackParamList>
>;

export function useJournalTextActionSheet() {
  const nav = useNavigation<Nav>();
  const [target, setTarget] = useState<JournalTextMenuTarget | null>(null);
  const targetRef = useRef<JournalTextMenuTarget | null>(null);
  useEffect(() => {
    targetRef.current = target;
  }, [target]);

  const open = useCallback((t: JournalTextMenuTarget) => {
    setTarget(t);
  }, []);

  const close = useCallback(() => setTarget(null), []);

  const addNote = useCallback(async () => {
    const t = targetRef.current;
    if (!t) return;
    try {
      const data = await loadJournal();
      const note = createJournalNoteFromFreeText({
        title: t.title,
        body: t.body,
        sourceLabel: t.sourceLabel,
        noteIndex: data.notes.length,
      });
      await saveJournal({ ...data, notes: [...data.notes, note] });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      nav.navigate('Journal');
      Alert.alert('Ежедневник', 'Заметка сохранена.');
      close();
    } catch {
      Alert.alert('Ежедневник', 'Не удалось сохранить заметку.');
    }
  }, [nav, close]);

  const addBoard = useCallback(async () => {
    const t = targetRef.current;
    if (!t) return;
    try {
      const data = await loadJournal();
      const active = data.boards.find((b) => b.id === data.activeBoardId);
      const card = createBoardCardFromFreeText({
        title: t.title,
        body: t.body,
        sourceLabel: t.sourceLabel,
        cardIndex: active?.cards.length ?? 0,
      });
      await saveJournal(appendCardToActiveBoard(data, card));
      await setJournalOpenTabPreference('board');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      nav.navigate('Journal');
      Alert.alert('Ежедневник', 'Стикер добавлен на доску.');
      close();
    } catch {
      Alert.alert('Ежедневник', 'Не удалось сохранить стикер.');
    }
  }, [nav, close]);

  const sheet = (
    <JournalTextActionSheet
      visible={target != null}
      target={target}
      onClose={close}
      onAddNote={() => void addNote()}
      onAddBoard={() => void addBoard()}
    />
  );

  return { open, close, target, sheet };
}
