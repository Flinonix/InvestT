import type { CompositeNavigationProp } from '@react-navigation/native';
import { useNavigation } from '@react-navigation/native';
import type { DrawerNavigationProp } from '@react-navigation/drawer';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as Haptics from 'expo-haptics';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import {
  createBoardCardFromCatalog,
  createBoardCardFromHeatmap,
  createJournalNoteFromCatalog,
  createJournalNoteFromHeatmap,
} from '../journal/instrumentJournal';
import { appendCardToActiveBoard } from '../journal/journalTypes';
import { loadJournal, saveJournal, setJournalOpenTabPreference } from '../journal/journalStorage';
import type { MainDrawerParamList, RootStackParamList } from '../navigation/RootNavigator';
import { InstrumentActionSheet, type InstrumentMenuTarget } from '../components/InstrumentActionSheet';

type Nav = CompositeNavigationProp<
  DrawerNavigationProp<MainDrawerParamList>,
  NativeStackNavigationProp<RootStackParamList>
>;

export function useInstrumentActionSheet() {
  const nav = useNavigation<Nav>();
  const [target, setTarget] = useState<InstrumentMenuTarget | null>(null);
  const targetRef = useRef<InstrumentMenuTarget | null>(null);
  useEffect(() => {
    targetRef.current = target;
  }, [target]);

  const open = useCallback((t: InstrumentMenuTarget) => {
    setTarget(t);
  }, []);

  const close = useCallback(() => setTarget(null), []);

  const openInstrument = useCallback(() => {
    const t = targetRef.current;
    if (!t) return;
    nav.navigate('Instrument', {
      market: t.market,
      symbol: t.symbol,
      displaySymbol: t.displaySymbol,
      description: t.description,
    });
    close();
  }, [nav, close]);

  const addNote = useCallback(async () => {
    const t = targetRef.current;
    if (!t) return;
    try {
      const data = await loadJournal();
      const note =
        t.heatmapTitle != null && t.changePct != null
          ? createJournalNoteFromHeatmap({
              market: t.market,
              symbol: t.symbol,
              displaySymbol: t.displaySymbol,
              name: t.name,
              heatmapTitle: t.heatmapTitle,
              changePct: t.changePct,
              price: t.price,
              noteIndex: data.notes.length,
            })
          : createJournalNoteFromCatalog({
              market: t.market,
              symbol: t.symbol,
              displaySymbol: t.displaySymbol,
              name: t.name,
              sourceLabel: t.sourceLabel,
              changePct: t.changePct,
              price: t.price,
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
      const cardIdx = active?.cards.length ?? 0;
      const card =
        t.heatmapTitle != null && t.changePct != null
          ? createBoardCardFromHeatmap({
              market: t.market,
              symbol: t.symbol,
              displaySymbol: t.displaySymbol,
              name: t.name,
              heatmapTitle: t.heatmapTitle,
              changePct: t.changePct,
              price: t.price,
              cardIndex: cardIdx,
            })
          : createBoardCardFromCatalog({
              market: t.market,
              symbol: t.symbol,
              displaySymbol: t.displaySymbol,
              name: t.name,
              sourceLabel: t.sourceLabel,
              changePct: t.changePct,
              price: t.price,
              cardIndex: cardIdx,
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
    <InstrumentActionSheet
      visible={target != null}
      target={target}
      onClose={close}
      onOpenInstrument={openInstrument}
      onAddNote={() => void addNote()}
      onAddBoard={() => void addBoard()}
    />
  );

  return { open, close, target, sheet };
}
