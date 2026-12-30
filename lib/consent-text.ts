// The consent wording, in one place, with a version. The version is stored with every answer, so it is always clear what the patient was shown.
// Only English has been written. The other languages show the English until a native reader has checked a translation: not translated here on purpose.
export const CONSENT_VERSION = "2027-01";
export const ASK_HINGLISH = "Main likhne ke liye record kar raha hoon, theek hai?";
export const WORDING = {
  en: { text: "Your doctor's app will record this visit to write your slip. The audio is deleted after it becomes text. You can say no.", needsNativeReader: false },
  hi: { text: "", needsNativeReader: true }, gu: { text: "", needsNativeReader: true }, ta: { text: "", needsNativeReader: true },
  te: { text: "", needsNativeReader: true }, bn: { text: "", needsNativeReader: true }, kn: { text: "", needsNativeReader: true },
} as const;
/** The words to show in a language: its own once a native reader has checked it, otherwise the English. */
export const wordingFor = (lang: string) => { const w = (WORDING as Record<string, { text: string; needsNativeReader: boolean }>)[lang]; return w && !w.needsNativeReader && w.text ? w.text : WORDING.en.text; };
export type Answer = "yes" | "no" | "withdrawn";
export type ConsentRecord = { answer: Answer; by: "patient" | "guardian"; guardian?: string; at: string };
