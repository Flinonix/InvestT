import { Ionicons } from '@expo/vector-icons';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { startActivityAsync } from 'expo-intent-launcher';
import React, { useCallback, useLayoutEffect, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { StickyPdfWebView } from '../components/journal/StickyPdfWebView';
import { useTheme } from '../context/ThemeContext';
import type { RootStackParamList } from '../navigation/RootNavigator';
import type { JournalStickyDocumentFormat } from '../journal/journalTypes';

type Props = NativeStackScreenProps<RootStackParamList, 'StickyDocumentViewer'>;

function mimeForFormat(format: JournalStickyDocumentFormat, fileName: string): string {
  if (format === 'pdf') return 'application/pdf';
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.docx')) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  return 'application/msword';
}

export function StickyDocumentViewerScreen({ navigation, route }: Props) {
  const { uri, fileName, format } = route.params;
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [pdfFallback, setPdfFallback] = useState(false);

  useLayoutEffect(() => {
    if (format === 'word') {
      navigation.replace('WordDocumentEditor', { uri, fileName });
    }
  }, [format, uri, fileName, navigation]);

  const openExternally = useCallback(async () => {
    const mime = mimeForFormat(format, fileName);
    try {
      if (Platform.OS === 'android') {
        const content = await FileSystem.getContentUriAsync(uri);
        await startActivityAsync('android.intent.action.VIEW', {
          data: content,
          type: mime,
          flags: 1,
        });
      } else {
        const can = await Sharing.isAvailableAsync();
        if (!can) {
          Alert.alert('Недоступно', 'Обмен файлами на этом устройстве недоступен.');
          return;
        }
        await Sharing.shareAsync(uri, {
          mimeType: mime,
          dialogTitle: fileName,
          UTI: format === 'pdf' ? 'com.adobe.pdf' : 'org.openxmlformats.wordprocessingml.document',
        });
      }
    } catch {
      Alert.alert('Не удалось открыть', 'Выберите приложение вручную или проверьте доступ к файлу.');
    }
  }, [uri, fileName, format]);

  if (format === 'word') {
    return (
      <View style={[styles.root, { backgroundColor: colors.bg, paddingTop: insets.top }]}>
        <View style={[styles.toolbar, { borderBottomColor: colors.border }]}>
          <Pressable onPress={() => navigation.goBack()} hitSlop={12} style={styles.toolBtn}>
            <Ionicons name="chevron-back" size={26} color={colors.text} />
          </Pressable>
          <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
            {fileName}
          </Text>
          <View style={{ width: 42 }} />
        </View>
        <View style={styles.centered}>
          <ActivityIndicator color={colors.blue} />
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: colors.bg, paddingTop: insets.top }]}>
      <View style={[styles.toolbar, { borderBottomColor: colors.border }]}>
        <Pressable
          onPress={() => navigation.goBack()}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Закрыть"
          style={styles.toolBtn}
        >
          <Ionicons name="chevron-back" size={26} color={colors.text} />
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
          {fileName}
        </Text>
        <Pressable
          onPress={() => void openExternally()}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Открыть во внешнем приложении"
          style={styles.toolBtn}
        >
          <Ionicons name="open-outline" size={22} color={colors.blue} />
        </Pressable>
      </View>

      {format === 'pdf' ? (
        <View style={styles.flex}>
          {pdfFallback ? (
            <View style={styles.centered}>
              <Text style={{ color: colors.muted, textAlign: 'center', marginBottom: 8, lineHeight: 22, paddingHorizontal: 16 }}>
                Не удалось показать PDF в приложении. Нужен интернет для загрузки просмотрщика (один раз) или откройте файл
                снаружи.
              </Text>
              <Pressable
                onPress={() => void openExternally()}
                style={[styles.cta, { backgroundColor: colors.blue }]}
              >
                <Text style={styles.ctaText}>Открыть во внешнем приложении</Text>
              </Pressable>
            </View>
          ) : (
            <StickyPdfWebView
              fileUri={uri}
              mode="allPages"
              style={styles.flex}
              onFatalError={() => setPdfFallback(true)}
            />
          )}
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.wordWrap, { paddingBottom: insets.bottom + 24 }]}
          keyboardShouldPersistTaps="handled"
        >
          <Ionicons name="document-text-outline" size={56} color={colors.muted} style={{ alignSelf: 'center' }} />
          <Text style={[styles.wordHint, { color: colors.text }]}>
            Редактирование Word внутри приложения не встроено. Откройте файл в Word, Google Docs или другом редакторе на
            устройстве.
          </Text>
          <Pressable
            onPress={() => void openExternally()}
            style={[styles.ctaWide, { backgroundColor: colors.blue }]}
          >
            <Text style={styles.ctaText}>Открыть во внешнем приложении</Text>
          </Pressable>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  toolBtn: { padding: 8 },
  title: { flex: 1, fontSize: 16, fontWeight: '700' },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  wordWrap: { padding: 24, paddingTop: 40 },
  wordHint: { fontSize: 15, lineHeight: 22, textAlign: 'center', marginTop: 20 },
  cta: { paddingHorizontal: 20, paddingVertical: 12, borderRadius: 12 },
  ctaWide: { marginTop: 24, paddingVertical: 14, borderRadius: 12, alignItems: 'center' },
  ctaText: { color: '#fff', fontWeight: '800', fontSize: 15 },
});
