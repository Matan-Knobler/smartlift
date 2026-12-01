import i18n from "i18next"
import { initReactI18next } from "react-i18next"
import en from "./locales/en.json"
import he from "./locales/he.json"

i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    he: { translation: he },
  },
  // Hebrew first, as decided in the spec
  lng: "he",
  // If a text is missing in the current language, show the English one
  fallbackLng: "en",
  // React already protects against injected HTML, so i18next doesn't need to
  interpolation: { escapeValue: false },
})

// The browser flips the layout from the page direction, so it must follow the language
function applyDirection(language: string) {
  document.documentElement.lang = language
  document.documentElement.dir = i18n.dir(language)
}

applyDirection(i18n.language)
i18n.on("languageChanged", applyDirection)

export default i18n