import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { BoardWidget, BoardWidgetConfig, JournalInstrumentRef } from '../../journal/journalTypes';
import { fetchGoogleNewsRss, formatNewsFetchError, type RssNewsItem } from '../../services/newsRss';
import { loadBlockedDomains } from '../../services/newsUserData';
import { filterNewsByBlockedDomains, formatNewsMetaLine, onlyRecent24h } from '../../utils/newsFormat';
import { fetchWithTimeout } from '../../utils/fetchWithTimeout';

const PANEL_MIN_H = 120;

type Colors = {
  text: string;
  muted: string;
  border: string;
  blue: string;
  card: string;
  surfaceMuted: string;
};

/** Геокодирование города для виджета погоды (Open-Meteo). */
export async function geocodeWeatherCity(name: string): Promise<{ lat: number; lon: number; label: string } | null> {
  const q = name.trim();
  if (!q) return null;
  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=1&language=ru`;
    const res = await fetchWithTimeout(url, { timeoutMs: 14_000 });
    if (!res.ok) return null;
    const j = (await res.json()) as {
      results?: { name: string; latitude: number; longitude: number; country?: string }[];
    };
    const r = j.results?.[0];
    if (!r || typeof r.latitude !== 'number' || typeof r.longitude !== 'number') return null;
    const label = r.country ? `${r.name}, ${r.country}` : r.name;
    return { lat: r.latitude, lon: r.longitude, label };
  } catch {
    return null;
  }
}

/** Выпадающая зона под виджетом погоды — как список у папки на доске. */
export function BoardWidgetWeatherPanel({
  widget,
  colors,
  placeIndex,
  onUpdateConfig,
  onClose,
}: {
  widget: BoardWidget;
  colors: Colors;
  placeIndex: number;
  onUpdateConfig: (id: string, config: BoardWidgetConfig) => void;
  onClose: () => void;
}) {
  const places = widget.config?.weatherPlaces ?? [];
  const [draft, setDraft] = useState('');

  const appendCity = useCallback(async () => {
    const name = draft.trim();
    if (!name) return;
    const g = await geocodeWeatherCity(name);
    if (!g) return;
    const list = [...places, { label: g.label, lat: g.lat, lon: g.lon }];
    onUpdateConfig(widget.id, {
      ...widget.config,
      weatherPlaces: list,
      weatherPlaceIndex: list.length - 1,
    });
    setDraft('');
    onClose();
  }, [draft, onClose, onUpdateConfig, places, widget.config, widget.id]);

  return (
    <View
      style={{
        position: 'absolute',
        left: widget.x,
        top: widget.y + widget.h,
        width: widget.w,
        minHeight: PANEL_MIN_H,
        zIndex: 280,
        borderLeftWidth: StyleSheet.hairlineWidth,
        borderRightWidth: StyleSheet.hairlineWidth,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderColor: colors.border,
        borderBottomLeftRadius: 12,
        borderBottomRightRadius: 12,
        backgroundColor: colors.card,
        paddingBottom: 10,
        shadowColor: '#000',
        shadowOpacity: 0.08,
        shadowRadius: 6,
        elevation: 8,
      }}
    >
      <Text style={{ paddingHorizontal: 10, paddingTop: 8, paddingBottom: 4, fontSize: 11, fontWeight: '700', color: colors.muted }}>
        Города
      </Text>
      <ScrollView style={{ maxHeight: 220 }} keyboardShouldPersistTaps="handled">
        {places.map((p, i) => (
          <Pressable
            key={`${p.label}-${i}`}
            onPress={() => {
              onUpdateConfig(widget.id, { ...widget.config, weatherPlaceIndex: i });
              onClose();
            }}
            style={({ pressed }) => ({
              paddingVertical: 12,
              paddingHorizontal: 10,
              borderTopWidth: StyleSheet.hairlineWidth,
              borderTopColor: colors.border,
              backgroundColor: pressed ? `${colors.blue}12` : 'transparent',
            })}
          >
            <Text style={{ fontSize: 15, color: colors.text, fontWeight: i === placeIndex ? '800' : '500' }}>
              {p.geo ? 'Рядом с вами' : p.label}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, marginTop: 6 }}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder="Добавить город"
          placeholderTextColor={colors.muted}
          style={{
            flex: 1,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: colors.border,
            borderRadius: 10,
            paddingHorizontal: 10,
            paddingVertical: 8,
            fontSize: 14,
            color: colors.text,
            backgroundColor: colors.surfaceMuted,
          }}
          onSubmitEditing={() => void appendCity()}
        />
        <Pressable
          onPress={() => void appendCity()}
          style={{
            width: 44,
            height: 44,
            borderRadius: 12,
            backgroundColor: colors.blue,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name="add" size={26} color="#fff" />
        </Pressable>
      </View>
    </View>
  );
}

/** Выпадающая зона новостей виджета: до 4 заголовков + переход в раздел «Новости». */
export function BoardWidgetNewsPanel({
  widget,
  colors,
  instr,
  onNavigateNewsSection,
}: {
  widget: BoardWidget;
  colors: Colors;
  instr: JournalInstrumentRef;
  onNavigateNewsSection: (query: string, label: string) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [items, setItems] = useState<RssNewsItem[]>([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setErr(null);
      try {
        const blocked = await loadBlockedDomains();
        const q = `${instr.name ?? instr.displaySymbol ?? instr.symbol} ${instr.symbol}`.trim();
        const raw = await fetchGoogleNewsRss(q, 10);
        let list = filterNewsByBlockedDomains(raw, blocked);
        list = onlyRecent24h(list).slice(0, 4);
        if (!cancelled) setItems(list);
      } catch (e) {
        if (!cancelled) setErr(formatNewsFetchError(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [instr.displaySymbol, instr.market, instr.name, instr.symbol]);

  const newsQuery = `${instr.name ?? instr.displaySymbol ?? instr.symbol} ${instr.symbol}`.trim();
  const newsLabel = (instr.displaySymbol ?? instr.symbol).toUpperCase();

  return (
    <View
      style={{
        position: 'absolute',
        left: widget.x,
        top: widget.y + widget.h,
        width: Math.max(widget.w, 260),
        minHeight: PANEL_MIN_H,
        zIndex: 280,
        borderLeftWidth: StyleSheet.hairlineWidth,
        borderRightWidth: StyleSheet.hairlineWidth,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderColor: colors.border,
        borderBottomLeftRadius: 12,
        borderBottomRightRadius: 12,
        backgroundColor: colors.card,
        paddingBottom: 10,
        shadowColor: '#000',
        shadowOpacity: 0.08,
        shadowRadius: 6,
        elevation: 8,
      }}
    >
      <Text style={{ paddingHorizontal: 12, paddingTop: 10, fontSize: 13, fontWeight: '800', color: colors.text }}>
        {newsLabel}
      </Text>
      {loading ? (
        <ActivityIndicator style={{ marginVertical: 16 }} color={colors.blue} />
      ) : err ? (
        <Text style={{ paddingHorizontal: 12, paddingVertical: 8, fontSize: 13, color: colors.muted }}>{err}</Text>
      ) : (
        <ScrollView style={{ maxHeight: 320 }} keyboardShouldPersistTaps="handled">
          {items.map((it, idx) => (
            <Pressable
              key={`${it.link}-${idx}`}
              onPress={() => {
                void WebBrowser.openBrowserAsync(it.link);
              }}
              style={({ pressed }) => ({
                paddingVertical: 12,
                paddingHorizontal: 12,
                borderTopWidth: idx === 0 ? 0 : StyleSheet.hairlineWidth,
                borderTopColor: colors.border,
                backgroundColor: pressed ? `${colors.blue}10` : 'transparent',
              })}
            >
              <Text style={{ fontSize: idx === 0 ? 16 : 15, fontWeight: idx === 0 ? '800' : '600', color: colors.text, lineHeight: 22 }}>
                {it.title}
              </Text>
              <Text style={{ fontSize: 12, color: colors.muted, marginTop: 4 }}>{formatNewsMetaLine(it)}</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
      <Pressable
        onPress={() => onNavigateNewsSection(newsQuery, newsLabel)}
        style={({ pressed }) => ({
          marginHorizontal: 10,
          marginTop: 8,
          paddingVertical: 12,
          borderRadius: 12,
          backgroundColor: pressed ? `${colors.blue}22` : colors.surfaceMuted,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.blue,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
        })}
      >
        <Ionicons name="newspaper-outline" size={20} color={colors.blue} />
        <Text style={{ fontSize: 14, fontWeight: '800', color: colors.blue }}>Все новости в разделе</Text>
      </Pressable>
    </View>
  );
}
