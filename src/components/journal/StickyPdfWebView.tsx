import * as FileSystem from 'expo-file-system/legacy';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { WebView } from 'react-native-webview';
import { buildStickyPdfViewerHtml } from '../../utils/stickyPdfViewerHtml';

type Props = {
  fileUri: string;
  mode: 'firstPage' | 'allPages';
  style?: StyleProp<ViewStyle>;
  backgroundColor?: string;
  /** Сообщить родителю о сбое чтения файла или загрузки скрипта в WebView */
  onFatalError?: () => void;
};

export function StickyPdfWebView({
  fileUri,
  mode,
  style,
  backgroundColor = '#525659',
  onFatalError,
}: Props) {
  const [html, setHtml] = useState<string | null>(null);
  const [phase, setPhase] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setPhase('loading');
      setHtml(null);
      try {
        const b64 = await FileSystem.readAsStringAsync(fileUri, { encoding: 'base64' });
        if (cancelled) return;
        setHtml(buildStickyPdfViewerHtml(b64, mode));
        setPhase('ready');
      } catch {
        if (!cancelled) {
          setPhase('error');
          onFatalError?.();
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [fileUri, mode]);

  if (phase === 'error') {
    return (
      <View style={[styles.center, { backgroundColor }, style]}>
        <Text style={{ color: '#bdbdbd', fontSize: 12, textAlign: 'center', paddingHorizontal: 8 }}>
          Не удалось показать PDF
        </Text>
      </View>
    );
  }

  if (!html) {
    return (
      <View style={[styles.center, { backgroundColor }, style]}>
        <ActivityIndicator color="#90caf9" />
      </View>
    );
  }

  return (
    <WebView
      source={{ html, baseUrl: 'https://cdnjs.cloudflare.com/' }}
      style={[{ backgroundColor }, style]}
      originWhitelist={['*']}
      mixedContentMode="always"
      scrollEnabled={mode === 'allPages'}
      showsVerticalScrollIndicator={mode === 'allPages'}
      javaScriptEnabled
      domStorageEnabled
      onError={() => {
        setPhase('error');
        onFatalError?.();
      }}
      onHttpError={() => {
        setPhase('error');
        onFatalError?.();
      }}
    />
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
});
