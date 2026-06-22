/** Структурированная справка в чате ассистента (рендер блоками, не сплошным текстом). */

export type AdvisorIntelSection = {
  title: string;
  body: string;
};

export type AdvisorIntelNewsItem = {
  title: string;
  metaLine: string;
  preview?: string;
  url: string;
};

export type AdvisorIntelPayload = {
  sections: AdvisorIntelSection[];
  newsItems?: AdvisorIntelNewsItem[];
  /** Учебные продолжения:риски, сценарии, сравнения (не официальный прогноз цены). */
  followUpPrompts?: string[];
};
