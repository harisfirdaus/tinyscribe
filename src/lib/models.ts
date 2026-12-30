export type TinyModel = {
  file: string;
  name: string;
  langs: string[];
};

// Katalog model tinyasr (sumber: TelegramMessenger/TinyASR di HuggingFace).
// Model di-download on-demand (~30-38 MB gz per model) dan di-cache permanen di browser.
export const MODELS: TinyModel[] = [
  { file: "en-ru-uk.tzf", name: "English, Russian, Ukrainian", langs: ["en", "ru", "uk"] },
  { file: "en-es-it-pt.tzf", name: "Spanish, Italian, Portuguese", langs: ["es", "it", "pt"] },
  { file: "uz.tzf", name: "Uzbek", langs: ["uz-Latn", "uz-Latin-Russian", "uz-Cyrl"] },
  { file: "fa.tzf", name: "Persian", langs: ["fa"] },
  { file: "en-km.tzf", name: "Khmer", langs: ["km"] },
  { file: "ar.tzf", name: "Arabic (standard + dialects)", langs: ["ar", "ar-EG", "ar-Levantine", "ar-Gulf", "ar-IQ", "ar-MA", "ar-DZ", "ar-TN", "ar-LY", "ar-SD", "ar-YE", "ar-MR"] },
  { file: "id-ms.tzf", name: "Indonesian, Malay", langs: ["id", "ms"] },
  { file: "fr-de.tzf", name: "French, German", langs: ["fr", "de"] },
  { file: "zh.tzf", name: "Chinese (Simplified, Traditional)", langs: ["zh-Hans", "zh-Hant"] },
  { file: "tr-az.tzf", name: "Turkish, Azerbaijani", langs: ["tr", "az"] },
  { file: "hi-mr-ur.tzf", name: "Hindi, Marathi, Urdu", langs: ["hi", "hi-Deva", "mr", "mr-Deva", "ur"] },
  { file: "pl-cs-sk.tzf", name: "Polish, Czech, Slovak", langs: ["pl", "cs", "sk"] },
  { file: "bg-sr-hr-bs-sl-mk.tzf", name: "Bulgarian, Serbian, Croatian, Bosnian, Slovenian, Macedonian", langs: ["bg", "sr", "sr_latn", "hr", "bs", "sl", "mk"] },
  { file: "ko.tzf", name: "Korean", langs: ["ko"] },
  { file: "vi.tzf", name: "Vietnamese", langs: ["vi"] },
  { file: "nl-sv-no-da-is-af.tzf", name: "Dutch, Swedish, Norwegian, Danish, Icelandic, Afrikaans", langs: ["nl", "sv", "no-Bokmål", "no-Nynorsk", "da", "is", "af"] },
  { file: "ja.tzf", name: "Japanese (Standard, Hiragana, Katakana)", langs: ["ja", "ja-Hira", "ja-Kana"] },
  { file: "he.tzf", name: "Hebrew", langs: ["he"] },
  { file: "kk-ky.tzf", name: "Kazakh, Kyrgyz", langs: ["kk", "ky"] },
  { file: "th-lo.tzf", name: "Thai, Lao", langs: ["th", "lo"] },
  { file: "my.tzf", name: "Burmese", langs: ["my"] },
  { file: "gu-bn-pa-si-or-as.tzf", name: "Gujarati, Bengali, Punjabi, Sinhala, Odia, Assamese", langs: ["gu", "bn", "pa", "si", "or", "as"] },
  { file: "ta-te-kn-ml.tzf", name: "Tamil, Telugu, Kannada, Malayalam", langs: ["ta", "te", "kn", "ml"] },
  { file: "hu-fi-et.tzf", name: "Hungarian, Finnish, Estonian", langs: ["hu", "fi", "et"] },
  { file: "ro-sq.tzf", name: "Romanian, Albanian", langs: ["ro", "sq"] },
  { file: "el.tzf", name: "Greek", langs: ["el"] },
  { file: "ka-hy.tzf", name: "Georgian, Armenian", langs: ["ka", "hy"] },
  { file: "yue.tzf", name: "Cantonese", langs: ["yue"] },
  { file: "lt-lv.tzf", name: "Lithuanian, Latvian", langs: ["lt", "lv"] },
  { file: "ku.tzf", name: "Kurdish (Kurmanji, Sorani)", langs: ["ku-Kurmanji", "ku-Sorani"] },
  { file: "tt-ba.tzf", name: "Tatar, Bashkir", langs: ["tt", "ba"] },
  { file: "mn.tzf", name: "Mongolian", langs: ["mn"] },
  { file: "tg.tzf", name: "Tajik", langs: ["tg"] },
  { file: "tk.tzf", name: "Turkmen", langs: ["tk"] },
  { file: "am.tzf", name: "Amharic", langs: ["am"] },
  { file: "be.tzf", name: "Belarusian", langs: ["be"] },
  { file: "bn.tzf", name: "Bengali", langs: ["bn"] },
];

// bahasa -> index MODELS (untuk auto-detect via tinylid)
export const MODEL_OF: Record<string, number> = {
  en: 0, ru: 0, uk: 0,
  es: 1, it: 1, pt: 1,
  uz: 2, fa: 3, km: 4,
  id: 6, ms: 6,
  fr: 7, de: 7,
  zh: 8,
  tr: 9, az: 9,
  hi: 10, mr: 10, ur: 10,
  pl: 11, cs: 11, sk: 11,
  bg: 12, sr: 12, hr: 12, bs: 12, sl: 12, mk: 12,
  ko: 13, vi: 14,
  nl: 15, sv: 15, no: 15, nn: 15, da: 15, is: 15, af: 15,
  ja: 16, he: 17,
  kk: 18, ky: 18,
  gu: 21, bn: 36, pa: 21, si: 21, or: 21, as: 21,
  ta: 22, te: 22, kn: 22, ml: 22,
  hu: 23, fi: 23, et: 23,
  ro: 24, sq: 24,
  el: 25,
  ka: 26, hy: 26,
  lt: 28, lv: 28,
  kmr: 29, ckb: 29, ku: 29,
  tt: 30, ba: 30,
  mn: 31, tg: 32, tk: 33, am: 34, be: 35,
};

const CODES: Record<string, string> = {
  nn: "no-Nynorsk",
  kmr: "ku-Kurmanji",
  ckb: "ku-Sorani",
};

const base = (t: string) => t.split("-")[0].toLowerCase();

// kode model untuk bahasa: "uz" -> "uz-Latn" (varian pertama yang cocok), dst.
export function codeFor(model: TinyModel, lang: string): string {
  const l = CODES[lang] ?? lang;
  if (model.langs.includes(l)) return l;
  return model.langs.find((t) => base(t) === l) ?? l;
}

const NAMES: Record<string, string> = {
  en: "English", ru: "Русский", uk: "Українська", es: "Español", it: "Italiano",
  pt: "Português", uz: "Oʻzbekcha", fa: "فارسی", km: "ខ្មែរ", ar: "العربية",
  id: "Bahasa Indonesia", ms: "Bahasa Melayu", fr: "Français", de: "Deutsch",
  zh: "中文", tr: "Türkçe", az: "Azərbaycan dili", hi: "हिन्दी", mr: "मराठी",
  ur: "اردو", pl: "Polski", cs: "Čeština", sk: "Slovenčina", bg: "Български",
  sr: "Српски", hr: "Hrvatski", bs: "Bosanski", sl: "Slovenščina", mk: "Македонски",
  ko: "한국어", vi: "Tiếng Việt", nl: "Nederlands", sv: "Svenska", da: "Dansk",
  no: "Norsk", is: "Íslenska", af: "Afrikaans", ja: "日本語", he: "עברית",
  kk: "Қазақша", ky: "Кыргызча", gu: "ગુજરાતી", bn: "বাংলা", pa: "ਪੰਜਾਬੀ",
  si: "සිංහල", or: "ଓଡ଼ିଆ", as: "অসমীয়া", ta: "தமிழ்", te: "తెలుగు",
  kn: "ಕನ್ನಡ", ml: "മലയാളം", hu: "Magyar", fi: "Suomi", et: "Eesti",
  ro: "Română", sq: "Shqip", el: "Ελληνικά", ka: "ქართული", hy: "Հայերեն",
  yue: "廣東話", lt: "Lietuvių", lv: "Latviešu", tt: "Татарча", ba: "Башҡортса",
  mn: "Монгол", tg: "Тоҷикӣ", tk: "Türkmençe", am: "አማርኛ", be: "Беларуская",
};

export function langLabel(tag: string): string {
  const b = base(tag);
  const name = NAMES[b];
  const variant = tag.split("-").slice(1);
  if (!variant.length) return name ?? tag;
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
  return `${name ?? b} (${variant.map(cap).join(", ")})`;
}
