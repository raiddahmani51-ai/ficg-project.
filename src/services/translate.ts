import {ApiError, apiRequest} from './api';
import {LanguageCode} from '../types/ficg';

export interface TranslationResponse {
  translatedText: string;
  originalText: string;
  detectedSourceLang: string;
  targetLang: string;
  alreadyInTargetLang?: boolean;
}

export async function translateTextViaServer(
  text: string,
  targetLang: LanguageCode
): Promise<TranslationResponse> {
  const clean = text.trim();
  if (!clean) {
    throw new ApiError('النص فارغ', 400, 'ERR_TRANSLATION_INVALID_TEXT');
  }

  // Privacy: transmit ONLY text & targetLang (no user/author/post metadata)
  const res = await apiRequest<TranslationResponse>('/api/translate', {
    method: 'POST',
    body: JSON.stringify({
      text: clean,
      targetLang,
    }),
  });

  const translated = String(res.translatedText || '').trim();
  if (!translated) {
    throw new ApiError('Translation failed', 503, 'ERR_TRANSLATION_FAILED');
  }

  const fakeBracketPrefix = /^\[[A-Z]{2,12}\]\s*/;
  if (
    fakeBracketPrefix.test(translated) &&
    translated.replace(fakeBracketPrefix, '').trim() === clean
  ) {
    throw new ApiError('Translation failed', 503, 'ERR_TRANSLATION_FAILED');
  }

  return {
    translatedText: translated,
    originalText: res.originalText || clean,
    detectedSourceLang: res.detectedSourceLang || 'auto',
    targetLang: res.targetLang || targetLang,
    alreadyInTargetLang: Boolean(res.alreadyInTargetLang),
  };
}
