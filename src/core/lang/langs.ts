// Every language the app speaks. `bcp47` drives speech recognition and text-to-speech.
export type Lang = 'hi' | 'en' | 'bn' | 'mr' | 'te' | 'ta' | 'gu' | 'ur' | 'kn' | 'or' | 'ml' | 'pa';

export interface LangInfo { code: Lang; name: string; english: string; bcp47: string; script?: RegExp; rtl?: boolean }

export const LANGS: LangInfo[] = [
  { code: 'hi', name: 'हिन्दी / Hinglish', english: 'Hindi', bcp47: 'hi-IN', script: /[ऀ-ॣ]/ },
  { code: 'en', name: 'English', english: 'English', bcp47: 'en-IN' },
  { code: 'bn', name: 'বাংলা', english: 'Bengali', bcp47: 'bn-IN', script: /[\u0980-\u09ff]/ },
  { code: 'mr', name: 'मराठी', english: 'Marathi', bcp47: 'mr-IN', script: /[ऀ-ॣ]/ },
  { code: 'te', name: 'తెలుగు', english: 'Telugu', bcp47: 'te-IN', script: /[\u0c00-\u0c7f]/ },
  { code: 'ta', name: 'தமிழ்', english: 'Tamil', bcp47: 'ta-IN', script: /[\u0b80-\u0bff]/ },
  { code: 'gu', name: 'ગુજરાતી', english: 'Gujarati', bcp47: 'gu-IN', script: /[\u0a80-\u0aff]/ },
  { code: 'ur', name: 'اردو', english: 'Urdu', bcp47: 'ur-IN', script: /[\u0600-\u06ff]/, rtl: true },
  { code: 'kn', name: 'ಕನ್ನಡ', english: 'Kannada', bcp47: 'kn-IN', script: /[\u0c80-\u0cff]/ },
  { code: 'or', name: 'ଓଡ଼ିଆ', english: 'Odia', bcp47: 'or-IN', script: /[\u0b00-\u0b7f]/ },
  { code: 'ml', name: 'മലയാളം', english: 'Malayalam', bcp47: 'ml-IN', script: /[\u0d00-\u0d7f]/ },
  { code: 'pa', name: 'ਪੰਜਾਬੀ', english: 'Punjabi', bcp47: 'pa-IN', script: /[\u0a00-\u0a7f]/ },
];
export const langInfo = (l: Lang) => LANGS.find((x) => x.code === l) ?? LANGS[0];
export const isLang = (x: unknown): x is Lang => LANGS.some((l) => l.code === x);

/** Scripts we can read but have no language pack for (Assamese letters, Sinhala, Thai, Chinese …). */
export const isUnsupportedScript = (s: string) =>
  /[\u09f0\u09f1]/.test(s) || /[^\p{Script=Latin}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Telugu}\p{Script=Tamil}\p{Script=Gujarati}\p{Script=Arabic}\p{Script=Kannada}\p{Script=Oriya}\p{Script=Malayalam}\p{Script=Gurmukhi}\p{Script=Common}\p{Script=Inherited}]/u.test(s);
