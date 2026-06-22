import React, { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { SoftSurface } from '../components/ui/SoftSurface';
import { primaryButtonBase, primaryButtonText, textInputBase } from '../theme/formControls';

export function AuthScreen() {
  const { colors, isDark, tokens, softUi } = useTheme();
  const styles = useMemo(
    () =>
      StyleSheet.create({
        root: {
          flex: 1,
          backgroundColor: colors.bg,
          justifyContent: 'center',
          padding: tokens.space.lg,
        },
        card: {
          padding: tokens.space.lg,
          gap: tokens.space.sm,
        },
        title: { color: colors.text, fontSize: 22, fontWeight: '800', marginBottom: tokens.space.sm },
        sub: { color: colors.muted, marginBottom: tokens.space.sm },
        subStrong: { color: colors.text, fontWeight: '700' },
        input: {
          ...textInputBase(colors, tokens, isDark, softUi),
          backgroundColor: colors.surfaceMuted,
        },
        btn: {
          ...primaryButtonBase(colors, tokens, softUi),
          marginTop: tokens.space.sm,
        },
        btnText: primaryButtonText,
        note: { color: colors.muted, fontSize: 12, marginTop: tokens.space.sm },
      }),
    [colors, isDark, tokens, softUi]
  );
  const { profile, register, login } = useAuth();
  const hasProfile = !!profile;
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [regLogin, setRegLogin] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regFullName, setRegFullName] = useState('');
  const [regBirthDate, setRegBirthDate] = useState('');
  const [regPassword, setRegPassword] = useState('');

  const heading = useMemo(
    () => (hasProfile ? 'Вход в профиль' : 'Создание профиля'),
    [hasProfile]
  );

  const submitLogin = async () => {
    const res = await login(identifier, password);
    if (!res.ok) Alert.alert('Ошибка входа', res.error);
  };

  const submitRegister = async () => {
    const res = await register({
      login: regLogin,
      email: regEmail,
      fullName: regFullName,
      birthDate: regBirthDate,
      password: regPassword,
    });
    if (!res.ok) Alert.alert('Ошибка регистрации', res.error);
  };

  return (
    <View style={styles.root}>
      <SoftSurface variant="card" style={styles.card}>
        <Text style={styles.title}>{heading}</Text>
        {!hasProfile ? (
          <>
            <TextInput
              style={styles.input}
              placeholder="Логин"
              placeholderTextColor={colors.muted}
              autoCapitalize="none"
              value={regLogin}
              onChangeText={setRegLogin}
            />
            <TextInput
              style={styles.input}
              placeholder="Email"
              placeholderTextColor={colors.muted}
              autoCapitalize="none"
              keyboardType="email-address"
              value={regEmail}
              onChangeText={setRegEmail}
            />
            <TextInput
              style={styles.input}
              placeholder="ФИО"
              placeholderTextColor={colors.muted}
              value={regFullName}
              onChangeText={setRegFullName}
            />
            <TextInput
              style={styles.input}
              placeholder="Дата рождения (ДД.ММ.ГГГГ)"
              placeholderTextColor={colors.muted}
              value={regBirthDate}
              onChangeText={setRegBirthDate}
            />
            <TextInput
              style={styles.input}
              placeholder="Пароль"
              placeholderTextColor={colors.muted}
              secureTextEntry
              value={regPassword}
              onChangeText={setRegPassword}
            />
            <Pressable style={styles.btn} onPress={submitRegister}>
              <Text style={styles.btnText}>Создать профиль</Text>
            </Pressable>
            <Text style={styles.note}>
              Профиль хранится только на этом устройстве. После удаления приложения данные удалятся.
            </Text>
          </>
        ) : (
          <>
            <Text style={styles.sub}>
              Введи логин или email профиля: <Text style={styles.subStrong}>{profile.login}</Text>
            </Text>
            <TextInput
              style={styles.input}
              placeholder="Логин или email"
              placeholderTextColor={colors.muted}
              autoCapitalize="none"
              value={identifier}
              onChangeText={setIdentifier}
            />
            <TextInput
              style={styles.input}
              placeholder="Пароль"
              placeholderTextColor={colors.muted}
              secureTextEntry
              value={password}
              onChangeText={setPassword}
            />
            <Pressable style={styles.btn} onPress={submitLogin}>
              <Text style={styles.btnText}>Войти</Text>
            </Pressable>
          </>
        )}
      </SoftSurface>
    </View>
  );
}
