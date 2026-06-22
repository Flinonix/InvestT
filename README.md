# InvestT

Мобильное приложение на **React Native / Expo** для учёта портфеля, симуляции сделок и анализа рынков. Данные портфеля, кошелька и профиля хранятся **локально на устройстве**; котировки подгружаются из внешних API.

> **Не является брокерским терминалом.** Сделки симулируются, ИИ-тренер даёт образовательные разборы, а не персональные инвестиционные рекомендации.

## Возможности

### Главные разделы

| Раздел | Описание |
|--------|----------|
| **Портфель** | Позиции по рынкам, P&L, лимитные заявки, тепловая карта, курсы ЦБ |
| **Рынок** | Каталог инструментов: MOEX, облигации, фьючерсы, ETF, крипто, глобальные акции, металлы |
| **Финансы** | Кошелёк (карты), накопления, история операций |
| **Профиль** | Рейтинг, достижения, кастомизация, годовой обзор |

### Боковое меню (drawer)

- **Стратегия** — цели, аллокация, сценарии
- **ИИ-тренер** — чат с контекстом портфеля, сравнения, экспорт заметок
- **Аналитика** — отчёты и панели анализа
- **Здоровье портфеля** — оценка диверсификации и рисков
- **Журнал / доска** — стикеры, заметки, графики, таблицы, фото
- **Новости** — RSS-ленты с привязкой к инструментам
- **Мессенджер** — локальный чат (демо-режим)
- **Настройки** — тема, уведомления, экспорт данных

### Рынки

Поддерживаемые рынки (`src/types/index.ts`):

`moex` · `bonds` · `futures` · `funds` · `crypto` · `global` · `metals`

## Стек

- **Expo SDK 55**, React 19, React Native 0.83
- **TypeScript** (strict)
- **React Navigation** — drawer, stack, material top tabs, pager
- **AsyncStorage** — локальное хранение
- **Vitest** — unit-тесты
- **patch-package** — патчи зависимостей (`patches/`)

## Требования

- **Node.js** ≥ 18 (CI использует 20)
- **npm**
- Для нативной сборки: [среда Expo / Android Studio / Xcode](https://docs.expo.dev/get-started/set-up-your-environment/)
- Для MCP logcat-инструментов: `adb` и подключённое Android-устройство

## Быстрый старт

```bash
npm install
cp .env.example .env   # опционально: ключи ИИ-тренера
npm run start
```

В терминале Expo:

- `a` — Android
- `i` — iOS
- `w` — web

После изменения `.env` перезапустите с очисткой кэша:

```bash
npm run start:clear
```

## Скрипты

| Команда | Описание |
|---------|----------|
| `npm run start` | Metro + Expo dev server |
| `npm run start:clear` | То же с очисткой кэша |
| `npm run android` | Сборка и запуск на Android (`expo run:android`) |
| `npm run ios` | Сборка и запуск на iOS |
| `npm run web` | Запуск в браузере |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest (все тесты) |
| `npm run test:advisor` | Тесты модуля advisor |
| `npm run test:advisor-context` | Тест контекста списка ассистента |

## Конфигурация

### Переменные окружения

Скопируйте `.env.example` → `.env` (файл в git не попадает).

| Переменная | Назначение |
|------------|------------|
| `EXPO_PUBLIC_ADVISOR_OPENAI_KEY` | Ключ OpenAI для ИИ-тренера |
| `EXPO_PUBLIC_ADVISOR_MODEL` | Модель (по умолчанию `gpt-4o-mini`) |
| `EXPO_PUBLIC_ADVISOR_PROXY_URL` | Свой прокси (ключ только на сервере) |
| `EXPO_PUBLIC_ADVISOR_OPENAI_BASE_URL` | Совместимый с OpenAI endpoint |
| `EXPO_PUBLIC_ADVISOR_STREAM` | `0` — ответ одним блоком |
| `EXPO_PUBLIC_ADVISOR_BACKEND_URL` | Задел под собственный шлюз InvestT |
| `EXPO_PUBLIC_ADVISOR_BACKEND_ENABLED` | `1` / `true` / `yes` |

Ключи также пробрасываются в `expo.extra` через `app.config.js` (доступ через `expo-constants`).

### Флаги возможностей

Локальные переключатели в `src/constants/featureFlags.ts`:

- `aiDryRunMode` — без сетевых запросов к ИИ (по умолчанию `true`)
- `advisorBackendGateway` — собственный бэкенд вместо прямого OpenAI (задел, `false`)
- `portfolioHealth`, `advancedAdvisorModes`, `taxFifoEstimate` и др.

## Источники данных

| Данные | Источник | Модуль |
|--------|----------|--------|
| Акции РФ, облигации, фьючерсы, ETF, металлы | [MOEX ISS](https://www.moex.com/) | `src/services/moex.ts` |
| Криптовалюты | Binance API | `src/services/binance.ts` |
| Глобальные акции | Yahoo Finance (резерв: Stooq) | `src/services/globalStocks.ts` |
| Курсы валют | ЦБ РФ (XML) | `src/services/cbr.ts` |
| Новости | RSS (Google News и др.) | `src/services/newsRss.ts` |
| Справки по компаниям | Wikipedia, открытые источники | `src/services/wikipediaBrief.ts` |

**Кэш котировок:** память + AsyncStorage. При ошибке сети показывается последний успешный курс с пометкой об устаревании (`src/services/quoteCache.ts`).

## Структура проекта

```
InvestT/
├── App.tsx                 # Корень: провайдеры контекста
├── app.json / app.config.js
├── src/
│   ├── components/         # UI-компоненты
│   ├── constants/          # Пресеты рынков, промпты ИИ, глоссарий
│   ├── context/            # Portfolio, Auth, Theme, Prefs, Watchlist…
│   ├── hooks/
│   ├── journal/            # Доска и заметки
│   ├── messenger/          # Локальный мессенджер
│   ├── navigation/         # Drawer, табы, кошелёк
│   ├── screens/            # Экраны приложения
│   ├── services/           # API котировок, новости, ИИ-тренер
│   ├── theme/
│   ├── types/
│   └── utils/              # Форматирование, FIFO P&L, тесты advisor
├── mcp/investt-dev-server/ # MCP-сервер для Cursor
├── patches/                # patch-package
├── assets/
└── .github/workflows/ci.yml
```

Папки `android/` и `ios/` генерируются при `expo prebuild` / `expo run:*` и перечислены в `.gitignore`.

## Сборка (EAS)

Конфигурация в `eas.json`:

| Профиль | Назначение |
|---------|------------|
| `development` | Dev client, internal |
| `preview` | APK для внутреннего тестирования |
| `production` | AAB для магазина |

```bash
npx eas build --profile preview --platform android
```

Требуется [EAS CLI](https://docs.expo.dev/build/setup/) и аккаунт Expo.

## MCP-сервер для разработки

В `.cursor/mcp.json` подключён локальный MCP `investt-dev` — инструменты для агента Cursor:

| Инструмент | Действие |
|------------|----------|
| `investt_typecheck` | `npm run typecheck` |
| `investt_test` | `npm run test` |
| `investt_android_logcat_tail` | Сырой `adb logcat` |
| `investt_android_logcat_filtered` | Logcat с фильтром React Native / крашей |

Сборка сервера:

```bash
cd mcp/investt-dev-server && npm install
node dist/server.js   # или npm run mcp
```

## CI

GitHub Actions (`.github/workflows/ci.yml`) на push/PR в `main` / `master`:

1. `npm ci`
2. `npm run typecheck`
3. `npm test`

## Тестирование

27+ unit-тестов (Vitest): котировки, advisor, журнал, FIFO P&L, новости, профиль.

```bash
npm test
npm run test:advisor
```

## Приватность и безопасность

- Портфель, сделки, карты (маскированные), профиль — **только на устройстве**
- Ключи API кладите в `.env`, не коммитьте
- Для продакшена рекомендуется **собственный прокси** для ИИ (`EXPO_PUBLIC_ADVISOR_PROXY_URL`), чтобы ключ OpenAI не попадал в клиент

## Лицензия

Проект приватный (`"private": true` в `package.json`).
