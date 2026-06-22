import type { MaterialTopTabBarProps } from '@react-navigation/material-top-tabs';
import React from 'react';
import { usePrefs } from '../context/PrefsContext';
import { MessengerBottomTabBar } from './MessengerBottomTabBar';
import { MessengerFloatingTabBar } from './MessengerFloatingTabBar';
import { normalizeMessengerTabBarStyle } from './messengerTabBarConfig';

/** Выбор стиля таббара из настроек: плавающая капсула или классическая полоса. */
export function MessengerTabBarHost(props: MaterialTopTabBarProps) {
  const { messengerTabBarStyle } = usePrefs();
  const style = normalizeMessengerTabBarStyle(messengerTabBarStyle);
  if (style === 'floating') {
    return <MessengerFloatingTabBar {...props} />;
  }
  return <MessengerBottomTabBar {...props} />;
}
