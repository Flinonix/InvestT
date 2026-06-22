import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import * as ImagePicker from 'expo-image-picker';
import React, { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../context/ThemeContext';
import type { RootStackParamList } from '../navigation/RootNavigator';
import {
  copyUriIntoPhotoWorks,
  loadPhotoWorks,
  removePhotoWork,
  type PhotoWorkItem,
} from '../photoWorks/photoWorksStorage';

type Props = NativeStackScreenProps<RootStackParamList, 'PhotoGallery'>;

const GAP = 6;

export function PhotoGalleryScreen({ navigation }: Props) {
  const { colors, isDark, tokens } = useTheme();
  const insets = useSafeAreaInsets();
  const { width: winW } = useWindowDimensions();
  const [items, setItems] = useState<PhotoWorkItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [picking, setPicking] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const list = await loadPhotoWorks();
      setItems(list);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  const tile = useMemo(() => {
    const pad = tokens.space.md * 2;
    return Math.floor((winW - pad - GAP * 2) / 3);
  }, [winW, tokens.space.md]);

  const pickAndOpenEditor = useCallback(async () => {
    setPicking(true);
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Доступ', 'Разрешите доступ к фото, чтобы загрузить снимок.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: false,
        quality: 0.9,
      });
      if (result.canceled) return;
      const uri = result.assets?.[0]?.uri;
      if (!uri) return;
      const item = await copyUriIntoPhotoWorks(uri);
      await refresh();
      navigation.navigate('PhotoEditor', { imageUri: item.uri });
    } catch {
      Alert.alert('Ошибка', 'Не удалось импортировать фото.');
    } finally {
      setPicking(false);
    }
  }, [navigation, refresh]);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: 'Мои работы',
      headerStyle: { backgroundColor: colors.headerSurface },
      headerTintColor: colors.text,
      headerTitleStyle: { fontWeight: '700' },
      headerRight: () => (
        <Pressable
          onPress={() => void pickAndOpenEditor()}
          disabled={picking}
          hitSlop={12}
          style={{ paddingHorizontal: 12, paddingVertical: 8 }}
          accessibilityLabel="Загрузить новое фото"
        >
          {picking ? (
            <ActivityIndicator color={colors.blue} size="small" />
          ) : (
            <Ionicons name="add-circle-outline" size={28} color={colors.blue} />
          )}
        </Pressable>
      ),
    });
  }, [navigation, colors, pickAndOpenEditor, picking]);

  const openWork = useCallback(
    (uri: string) => {
      navigation.navigate('PhotoEditor', { imageUri: uri });
    },
    [navigation]
  );

  const confirmDelete = useCallback(
    (it: PhotoWorkItem) => {
      Alert.alert('Удалить работу?', 'Файл будет удалён из приложения.', [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Удалить',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              await removePhotoWork(it.id);
              await refresh();
            })();
          },
        },
      ]);
    },
    [refresh]
  );

  const renderItem = useCallback(
    ({ item }: { item: PhotoWorkItem }) => (
      <Pressable
        onPress={() => openWork(item.uri)}
        onLongPress={() => confirmDelete(item)}
        style={[
          styles.cell,
          {
            width: tile,
            height: tile,
            marginBottom: GAP,
            backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)',
          },
        ]}
        accessibilityLabel={item.title ?? 'Работа'}
        accessibilityHint="Открыть в редакторе. Удерживайте для удаления."
      >
        <Image source={{ uri: item.uri }} style={styles.thumb} resizeMode="cover" />
      </Pressable>
    ),
    [tile, isDark, openWork, confirmDelete]
  );

  return (
    <View style={[styles.root, { backgroundColor: colors.bg }]}>
      <Text style={[styles.hint, { color: colors.muted, paddingHorizontal: tokens.space.md }]}>
        Нажмите «+» чтобы загрузить фото. Тап по миниатюре — редактор. Удержание — удалить.
      </Text>
      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator color={colors.blue} size="large" />
        </View>
      ) : items.length === 0 ? (
        <View style={[styles.empty, { paddingBottom: insets.bottom + 24 }]}>
          <Ionicons name="images-outline" size={56} color={colors.muted} />
          <Text style={[styles.emptyTitle, { color: colors.text }]}>Пока нет работ</Text>
          <Text style={[styles.emptyBody, { color: colors.muted }]}>
            Загрузите снимок с устройства — он появится здесь и откроется в редакторе.
          </Text>
          <Pressable
            onPress={() => void pickAndOpenEditor()}
            disabled={picking}
            style={[styles.emptyBtn, { backgroundColor: colors.blue }]}
          >
            <Ionicons name="cloud-upload-outline" size={22} color="#fff" />
            <Text style={styles.emptyBtnText}>Загрузить фото</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(it) => it.id}
          numColumns={3}
          columnWrapperStyle={styles.row}
          contentContainerStyle={[
            styles.listContent,
            { paddingHorizontal: tokens.space.md, paddingBottom: insets.bottom + 24 },
          ]}
          renderItem={renderItem}
        />
      )}

      {!loading && items.length > 0 ? (
        <Pressable
          style={[
            styles.fab,
            {
              backgroundColor: colors.blue,
              bottom: Math.max(insets.bottom, 16) + 8,
              left: Math.max(insets.left, 16),
            },
          ]}
          onPress={() => void pickAndOpenEditor()}
          disabled={picking}
          accessibilityLabel="Загрузить новое фото"
        >
          {picking ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Ionicons name="add" size={30} color="#fff" />
          )}
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  hint: { fontSize: 13, lineHeight: 18, paddingTop: 10, paddingBottom: 6 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  listContent: { paddingTop: 4 },
  row: { gap: GAP, marginBottom: 0 },
  cell: { borderRadius: 10, overflow: 'hidden' },
  thumb: { width: '100%', height: '100%' },
  empty: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
    gap: 12,
  },
  emptyTitle: { fontSize: 20, fontWeight: '800', marginTop: 8 },
  emptyBody: { fontSize: 15, lineHeight: 22, textAlign: 'center' },
  emptyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 16,
    paddingHorizontal: 22,
    paddingVertical: 14,
    borderRadius: 14,
  },
  emptyBtnText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  fab: {
    position: 'absolute',
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.28,
    shadowRadius: 5,
  },
});
