/**
 * Конфиг Expo: подмешиваем app.json и пробрасываем ключи ИИ из .env в extra
 * (доступ через expo-constants, если Metro не подставил EXPO_PUBLIC_*).
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const appJson = require('./app.json');

module.exports = {
  expo: {
    ...appJson.expo,
    plugins: Array.from(new Set([...(appJson.expo.plugins || []), '@react-native-community/datetimepicker'])),
    extra: {
      ...(appJson.expo.extra || {}),
      advisorOpenAiKey: process.env.EXPO_PUBLIC_ADVISOR_OPENAI_KEY ?? '',
      advisorProxyUrl: process.env.EXPO_PUBLIC_ADVISOR_PROXY_URL ?? '',
      advisorModel: process.env.EXPO_PUBLIC_ADVISOR_MODEL ?? '',
      advisorStream: process.env.EXPO_PUBLIC_ADVISOR_STREAM ?? '',
      advisorOpenAiBaseUrl: process.env.EXPO_PUBLIC_ADVISOR_OPENAI_BASE_URL ?? '',
      /** Задел под шлюз InvestT (см. advisorBackendConfig); пока не используется в рантайме. */
      advisorBackendBaseUrl: process.env.EXPO_PUBLIC_ADVISOR_BACKEND_URL ?? '',
      advisorBackendEnabled: process.env.EXPO_PUBLIC_ADVISOR_BACKEND_ENABLED ?? '',
    },
  },
};
