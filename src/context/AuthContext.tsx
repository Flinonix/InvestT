import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import * as FileSystem from 'expo-file-system';

const PROFILE_KEY = '@invest_auth_profile_v1';
const SESSION_KEY = '@invest_auth_session_v1';
const PORTFOLIO_KEY = '@invest_sim_state_v1';

export interface UserProfile {
  login: string;
  email: string;
  fullName: string;
  birthDate: string;
  password: string;
  photoUri?: string;
  /** Верификация по паспортным данным (локально на устройстве) */
  identityVerified?: boolean;
  passportSeries?: string;
  passportNumber?: string;
}

interface AuthContextValue {
  loading: boolean;
  profile: UserProfile | null;
  isAuthenticated: boolean;
  register: (payload: UserProfile) => Promise<{ ok: true } | { ok: false; error: string }>;
  login: (identifier: string, password: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  logout: () => Promise<void>;
  setProfilePhoto: (photoUri?: string) => Promise<void>;
  updateProfile: (patch: { fullName?: string; birthDate?: string }) => Promise<{ ok: true } | { ok: false; error: string }>;
  verifyIdentity: (input: {
    passportSeries: string;
    passportNumber: string;
  }) => Promise<{ ok: true } | { ok: false; error: string }>;
  deleteProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function normalizeEmail(v: string): string {
  return v.trim().toLowerCase();
}

function normalizeLogin(v: string): string {
  return v.trim().toLowerCase();
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [profileRaw, sessionRaw] = await Promise.all([
          AsyncStorage.getItem(PROFILE_KEY),
          AsyncStorage.getItem(SESSION_KEY),
        ]);
        if (!mounted) return;
        if (profileRaw) setProfile(JSON.parse(profileRaw) as UserProfile);
        setIsAuthenticated(sessionRaw === '1');
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const register: AuthContextValue['register'] = async (payload) => {
    const login = normalizeLogin(payload.login);
    const email = normalizeEmail(payload.email);
    const fullName = payload.fullName.trim();
    const birthDate = payload.birthDate.trim();
    const password = payload.password;
    if (!login || !email || !fullName || !birthDate || !password) {
      return { ok: false, error: 'Заполни все поля.' };
    }
    if (!email.includes('@')) {
      return { ok: false, error: 'Некорректный email.' };
    }
    if (password.length < 4) {
      return { ok: false, error: 'Пароль должен быть не короче 4 символов.' };
    }
    const next: UserProfile = { login, email, fullName, birthDate, password, identityVerified: false };
    await AsyncStorage.setItem(PROFILE_KEY, JSON.stringify(next));
    await AsyncStorage.setItem(SESSION_KEY, '1');
    setProfile(next);
    setIsAuthenticated(true);
    return { ok: true };
  };

  const login: AuthContextValue['login'] = async (identifier, password) => {
    if (!profile) return { ok: false, error: 'Профиль не создан.' };
    const id = identifier.trim().toLowerCase();
    const passOk = profile.password === password;
    const loginOk = profile.login === id || profile.email === id;
    if (!loginOk || !passOk) {
      return { ok: false, error: 'Неверный логин/email или пароль.' };
    }
    await AsyncStorage.setItem(SESSION_KEY, '1');
    setIsAuthenticated(true);
    return { ok: true };
  };

  const logout = async () => {
    await AsyncStorage.setItem(SESSION_KEY, '0');
    setIsAuthenticated(false);
  };

  const setProfilePhoto: AuthContextValue['setProfilePhoto'] = async (photoUri) => {
    if (!profile) return;

    const prevPhotoUri = profile.photoUri;
    const next: UserProfile = { ...profile, photoUri: photoUri || undefined };

    await AsyncStorage.setItem(PROFILE_KEY, JSON.stringify(next));
    setProfile(next);

    // Удаляем старый файл, чтобы не копить мусор
    if (prevPhotoUri && prevPhotoUri !== next.photoUri) {
      try {
        await FileSystem.deleteAsync(prevPhotoUri, { idempotent: true });
      } catch {
        // Игнорируем ошибки удаления: профиль всё равно обновлён
      }
    }
  };

  const updateProfile: AuthContextValue['updateProfile'] = async (patch) => {
    if (!profile) return { ok: false, error: 'Профиль не найден.' };
    const fullName = (patch.fullName ?? profile.fullName).trim();
    const birthDate = (patch.birthDate ?? profile.birthDate).trim();
    if (!fullName || !birthDate) {
      return { ok: false, error: 'ФИО и дата рождения обязательны.' };
    }
    const next: UserProfile = { ...profile, fullName, birthDate };
    await AsyncStorage.setItem(PROFILE_KEY, JSON.stringify(next));
    setProfile(next);
    return { ok: true };
  };

  const verifyIdentity = useCallback<AuthContextValue['verifyIdentity']>(
    async (input) => {
      if (!profile) return { ok: false, error: 'Профиль не найден.' };
      if (profile.identityVerified) {
        return { ok: false, error: 'Профиль уже верифицирован.' };
      }
      const series = input.passportSeries.replace(/\D/g, '');
      const number = input.passportNumber.replace(/\D/g, '');
      if (series.length !== 4) {
        return { ok: false, error: 'Серия паспорта: 4 цифры (например 1234).' };
      }
      if (number.length !== 6) {
        return { ok: false, error: 'Номер паспорта: 6 цифр.' };
      }
      const next: UserProfile = {
        ...profile,
        identityVerified: true,
        passportSeries: series,
        passportNumber: number,
      };
      await AsyncStorage.setItem(PROFILE_KEY, JSON.stringify(next));
      setProfile(next);
      return { ok: true };
    },
    [profile]
  );

  const deleteProfile = async () => {
    const photoUri = profile?.photoUri;
    if (photoUri) {
      try {
        await FileSystem.deleteAsync(photoUri, { idempotent: true });
      } catch {
        // ignore
      }
    }

    await AsyncStorage.multiRemove([PROFILE_KEY, SESSION_KEY, PORTFOLIO_KEY]);
    setProfile(null);
    setIsAuthenticated(false);
  };

  const value = useMemo(
    () => ({
      loading,
      profile,
      isAuthenticated,
      register,
      login,
      logout,
      setProfilePhoto,
      updateProfile,
      verifyIdentity,
      deleteProfile,
    }),
    [loading, profile, isAuthenticated, verifyIdentity]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const v = useContext(AuthContext);
  if (!v) throw new Error('useAuth must be used inside AuthProvider');
  return v;
}

