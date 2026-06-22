import type { RouteProp } from '@react-navigation/native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import type { RootStackParamList } from '../navigation/RootNavigator';
import type { Market } from '../types';
import { ContextHintBanner } from '../components/ContextHintBanner';
import { TradeFormContent } from '../components/TradeFormContent';
import { createJournalNoteFromTradeFill } from '../journal/instrumentJournal';
import { enqueuePendingJournalNote } from '../journal/pendingJournal';

export function TradeScreen() {
  const route = useRoute<RouteProp<RootStackParamList, 'Trade'>>();
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { market, symbol, displaySymbol, name, side, orderMode: initialMode } = route.params;
  const { colors, tokens } = useTheme();

  const closeTradeFlow = useCallback(() => {
    nav.goBack();
    nav.goBack();
  }, [nav]);

  const onMarketFillSuccess = useCallback(
    (payload: {
      side: 'buy' | 'sell';
      market: Market;
      symbol: string;
      displaySymbol: string;
      name: string;
      quantity: number;
      executedPrice: number;
      settlement: 'RUB' | 'USD';
    }) => {
      Alert.alert(
        'Ежедневник',
        'Создать заметку со сделкой и тикером?',
        [
          { text: 'Нет', style: 'cancel', onPress: closeTradeFlow },
          {
            text: 'Да',
            onPress: () => {
              enqueuePendingJournalNote(
                createJournalNoteFromTradeFill({
                  ...payload,
                  noteIndex: Math.floor(Math.random() * 6),
                })
              );
              nav.pop(2);
              nav.navigate('Main', { screen: 'Journal' });
            },
          },
        ],
        { cancelable: true, onDismiss: closeTradeFlow }
      );
    },
    [closeTradeFlow, nav]
  );

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg, padding: tokens.space.lg }}
      keyboardShouldPersistTaps="handled"
    >
      <ContextHintBanner hintKey="screen_trade_v1" title="Заявка">
        Рыночная цена имитирует проскальзывание; лимитная — исполняется, когда котировка достигает указанного уровня.
        Проверяйте комиссию и остаток на счёте.
      </ContextHintBanner>
      <TradeFormContent
        side={side}
        market={market}
        symbol={symbol}
        displaySymbol={displaySymbol}
        name={name}
        initialOrderMode={initialMode ?? 'market'}
        onSuccess={closeTradeFlow}
        onMarketFillSuccess={onMarketFillSuccess}
      />
      <View style={{ height: tokens.space.xxxxl }} />
    </ScrollView>
  );
}
