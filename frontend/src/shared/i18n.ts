import i18n from "i18next"
import { initReactI18next } from "react-i18next"
import en from "../locales/en.json"
import he from "../locales/he.json"
import { readStored, writeStored } from "./storage"

const LANGUAGES = ["he", "en"]

// Saved in the browser, so the choice survives a refresh. Anyone can edit browser storage,
// so only a language the app really has is used
const stored = readStored("language")
const savedLanguage = stored !== null && LANGUAGES.includes(stored) ? stored : null

i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    he: { translation: he },
  },
  // Hebrew for first-time visitors, as decided in the spec
  lng: savedLanguage ?? "he",
  // If a text is missing in the current language, show the English one
  fallbackLng: "en",
  // React already protects against injected HTML, so i18next doesn't need to
  interpolation: { escapeValue: false },
  // An empty text is a real translation, not a missing one: English "Legs day." has nothing
  // before the area, where Hebrew has "יום ". Without this, the key's name would show instead
  returnEmptyString: true,
})

// The browser flips the layout from the page direction, so it must follow the language
function applyDirection(language: string) {
  document.documentElement.lang = language
  document.documentElement.dir = i18n.dir(language)
}

function saveLanguage(language: string) {
  writeStored("language", language)
}

applyDirection(i18n.language)
i18n.on("languageChanged", applyDirection)
i18n.on("languageChanged", saveLanguage)

export default i18n