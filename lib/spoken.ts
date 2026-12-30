/** Languages the doctor can choose. Guessing afresh on every short clip is what made Gujarati fail. */
export const SPOKEN = {
  unknown: ["Detect it for me", ""], "gu-IN": ["ગુજરાતી", "Gujarati"], "hi-IN": ["हिन्दी / Hinglish", "Hindi"], "en-IN": ["English", "English"], "mr-IN": ["मराठी", "Marathi"], "bn-IN": ["বাংলা", "Bengali"],
  "ta-IN": ["தமிழ்", "Tamil"], "te-IN": ["తెలుగు", "Telugu"], "kn-IN": ["ಕನ್ನಡ", "Kannada"], "ml-IN": ["മലയാളം", "Malayalam"], "pa-IN": ["ਪੰਜਾਬੀ", "Punjabi"], "od-IN": ["ଓଡ଼ିଆ", "Odia"],
} as const;
export type Spoken = keyof typeof SPOKEN;
/** Medicine names the speech service is told to expect, on every call. */
export const COMMON_TERMS = ["Dolo", "Pan-D", "Augmentin", "Azithral", "Telma", "Glycomet", "Ecosprin", "Montair-LC", "Combiflam", "Thyronorm", "Zerodol-SP", "Meftal-Spas", "Amlokind", "Cetzine", "Omez", "Taxim-O"];
