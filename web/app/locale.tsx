'use client'
import { createContext, useContext, useEffect, useState } from 'react'
import english from './en.json'
type Locale = 'ru' | 'en'
type Message = keyof typeof english
interface LocaleContext {
  lang: Locale
  choose: (locale: Locale) => void
  t: (message: Message) => string
  errorText: (message: string) => string
}
const Context = createContext<LocaleContext | null>(null)
export function useLanguage() {
  const context = useContext(Context)
  if (!context) throw Error('Missing language provider')
  return context
}
export function Language({ children }: { children: React.ReactNode }) {
  const [lang, set] = useState<Locale>('ru')
  useEffect(() => {
    try {
      if (localStorage.getItem('predictx.lang') === 'en') set('en')
    } catch {
      /* Storage may be disabled. */
    }
  }, [])
  function choose(value: Locale) {
    set(value)
    try {
      localStorage.setItem('predictx.lang', value)
    } catch {
      /* Keep this session's choice. */
    }
  }
  function t(message: Message) {
    return lang === 'en' ? english[message] : message
  }
  function errorText(message: string) {
    if (Object.hasOwn(english, message)) return t(message as Message)
    return lang === 'en'
      ? 'Request failed. Please try again.'
      : 'Не удалось выполнить запрос. Попробуйте ещё раз.'
  }
  useEffect(() => {
    document.documentElement.lang = lang
    document.title = 'PredictX | ' + (lang === 'ru' ? 'Рынки прогнозов' : english['Рынки прогнозов'])
    document
      .querySelector('meta[name=description]')
      ?.setAttribute(
        'content',
        lang === 'ru'
          ? 'Учебный терминал бинарных прогнозов'
          : 'Practice binary price predictions with a demo account',
      )
  }, [lang])
  return <Context.Provider value={{ lang, choose, t, errorText }}>{children}</Context.Provider>
}
