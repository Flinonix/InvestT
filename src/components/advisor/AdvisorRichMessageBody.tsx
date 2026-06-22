import { Ionicons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import { Linking, Pressable, StyleSheet, Text, type TextStyle, View } from 'react-native';

export type TextUrlSegment = { kind: 'text' | 'url'; value: string };

/** Разбивает строку на текст и URL (http/https). */
export function splitTextByUrls(input: string): TextUrlSegment[] {
  if (!input) return [{ kind: 'text', value: '' }];
  const re = /https?:\/\/[^\s\[\]<>"]+/gi;
  const parts: TextUrlSegment[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(input)) !== null) {
    const start = m.index;
    if (start > last) parts.push({ kind: 'text', value: input.slice(last, start) });
    let url = m[0];
    url = url.replace(/[.,;:!?)»]+$/, '');
    parts.push({ kind: 'url', value: url });
    last = m.index + m[0].length;
  }
  if (last < input.length) parts.push({ kind: 'text', value: input.slice(last) });
  return parts.length > 0 ? parts : [{ kind: 'text', value: input }];
}

function hostFromUrl(url: string): string {
  try {
    const u = new URL(url);
    return u.hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

type Props = {
  text: string;
  /** Основной стиль абзаца (цвет, шрифт, межстрочный). */
  textStyle: TextStyle;
  accentColor: string;
  /** Фон кнопки источника */
  chipBg: string;
  borderColor: string;
};

/**
 * Текст сообщения ИИ: URL не голым текстом, а кнопкой «Источник».
 */
export function AdvisorRichMessageBody({ text, textStyle, accentColor, chipBg, borderColor }: Props) {
  const segments = useMemo(() => splitTextByUrls(text), [text]);

  const hasUrl = segments.some((s) => s.kind === 'url');
  if (!hasUrl) {
    return <Text style={textStyle}>{text}</Text>;
  }

  return (
    <View style={styles.column}>
      {segments.map((seg, i) =>
        seg.kind === 'text' ? (
          seg.value.length > 0 ? (
            <Text key={i} style={textStyle}>
              {seg.value}
            </Text>
          ) : null
        ) : (
          <Pressable
            key={i}
            style={[
              styles.sourceBtn,
              { backgroundColor: chipBg, borderColor },
            ]}
            onPress={() => void Linking.openURL(seg.value)}
            accessibilityRole="link"
            accessibilityLabel={`Открыть источник ${hostFromUrl(seg.value) || 'в браузере'}`}
          >
            <Ionicons name="open-outline" size={18} color={accentColor} />
            <View style={styles.sourceBtnTextWrap}>
              <Text style={[styles.sourceBtnTitle, { color: accentColor }]}>Источник</Text>
              {hostFromUrl(seg.value) ? (
                <Text style={[styles.sourceBtnHost, { color: accentColor }]} numberOfLines={1}>
                  {hostFromUrl(seg.value)}
                </Text>
              ) : null}
            </View>
            <Ionicons name="chevron-forward" size={16} color={accentColor} />
          </Pressable>
        )
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  column: { flexDirection: 'column', alignItems: 'stretch', gap: 10 },
  sourceBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    alignSelf: 'stretch',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  sourceBtnTextWrap: { flex: 1, minWidth: 0 },
  sourceBtnTitle: { fontSize: 15, fontWeight: '800' },
  sourceBtnHost: { fontSize: 12, fontWeight: '600', opacity: 0.85, marginTop: 2 },
});
