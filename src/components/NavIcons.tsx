import { Ionicons } from '@expo/vector-icons';
import React from 'react';

type IconProps = { color: string; size: number };

/** Иконки нижней панели — линейный стиль (как в крипто-приложениях) */
export function TabIconPortfolio({ color, size }: IconProps) {
  return <Ionicons name="pie-chart-outline" size={size} color={color} />;
}

export function TabIconMarket({ color, size }: IconProps) {
  return <Ionicons name="stats-chart-outline" size={size} color={color} />;
}

export function TabIconHistory({ color, size }: IconProps) {
  return <Ionicons name="time-outline" size={size} color={color} />;
}

export function TabIconStatistics({ color, size }: IconProps) {
  return <Ionicons name="bar-chart-outline" size={size} color={color} />;
}

export function TabIconAnalysis({ color, size }: IconProps) {
  return <Ionicons name="git-network-outline" size={size} color={color} />;
}

/** Аналитика (статистика + анализ) */
export function TabIconAnalytics({ color, size }: IconProps) {
  return <Ionicons name="analytics-outline" size={size} color={color} />;
}

export function TabIconNews({ color, size }: IconProps) {
  return <Ionicons name="newspaper-outline" size={size} color={color} />;
}

export function TabIconSavings({ color, size }: IconProps) {
  return <Ionicons name="business-outline" size={size} color={color} />;
}

export function TabIconFunds({ color, size }: IconProps) {
  return <Ionicons name="wallet-outline" size={size} color={color} />;
}

/** Финансы (нижняя вкладка): кошелёк, накопления, история */
export function TabIconWallet({ color, size }: IconProps) {
  return <Ionicons name="wallet-outline" size={size} color={color} />;
}

/** Профиль — тот же линейный стиль, что и остальные вкладки */
export function TabIconProfile({ color, size }: IconProps) {
  return <Ionicons name="person-outline" size={size} color={color} />;
}

export function TabIconStrategy({ color, size }: IconProps) {
  return <Ionicons name="rocket-outline" size={size} color={color} />;
}

/** Боковое меню */
export function DrawerIconProfile({ color, size }: IconProps) {
  return <Ionicons name="person-circle-outline" size={size} color={color} />;
}

export function DrawerIconMarket({ color, size }: IconProps) {
  return <Ionicons name="trending-up-outline" size={size} color={color} />;
}

/** История операций (вкладка и боковое меню) */
export function DrawerIconHistory({ color, size }: IconProps) {
  return <Ionicons name="time-outline" size={size} color={color} />;
}

export function DrawerIconStatistics({ color, size }: IconProps) {
  return <Ionicons name="bar-chart-outline" size={size} color={color} />;
}

export function DrawerIconAnalysis({ color, size }: IconProps) {
  return <Ionicons name="git-network-outline" size={size} color={color} />;
}

export function DrawerIconAnalytics({ color, size }: IconProps) {
  return <Ionicons name="analytics-outline" size={size} color={color} />;
}

export function DrawerIconNews({ color, size }: IconProps) {
  return <Ionicons name="newspaper-outline" size={size} color={color} />;
}

export function DrawerIconPortfolio({ color, size }: IconProps) {
  return <Ionicons name="pie-chart-outline" size={size} color={color} />;
}

export function DrawerIconFunds({ color, size }: IconProps) {
  return <Ionicons name="card-outline" size={size} color={color} />;
}

export function DrawerIconWallet({ color, size }: IconProps) {
  return <Ionicons name="wallet-outline" size={size} color={color} />;
}

export function DrawerIconSettings({ color, size }: IconProps) {
  return <Ionicons name="settings-outline" size={size} color={color} />;
}

export function DrawerIconSavings({ color, size }: IconProps) {
  return <Ionicons name="layers-outline" size={size} color={color} />;
}

export function DrawerIconStrategy({ color, size }: IconProps) {
  return <Ionicons name="rocket-outline" size={size} color={color} />;
}

/** ИИ-тренер (симулятор, обучение) */
export function DrawerIconAdvisor({ color, size }: IconProps) {
  return <Ionicons name="school-outline" size={size} color={color} />;
}
