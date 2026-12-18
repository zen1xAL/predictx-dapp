'use client'
import { createContext, useContext, useRef } from 'react'
import { usePathname } from 'next/navigation'
import Link from 'next/link'
import {
  ChartCandlestick,
  ChevronDown,
  CircleHelp,
  History,
  LayoutGrid,
  LogOut,
  PieChart,
  Wallet,
  X,
  ArrowUpRight,
} from 'lucide-react'
import { useMarket } from './use-market'
import { tradePath } from './ui'
import { useLanguage } from './locale'
import { Balance, RoundResults } from './round-results'
import { type Pair } from '../../shared/market'

export type Session = ReturnType<typeof useMarket>
const Context = createContext<Session | null>(null)
export function useSession() {
  const state = useContext(Context)
  if (!state) throw Error('Missing market provider')
  return state
}
function Brand() {
  return (
    <Link className="brand" href="/">
      <svg width="34" height="34" viewBox="0 0 36 36" fill="currentColor">
        <path d="M1 28L14 6H21L8 28ZM14 28L27 6H34L21 28Z M1 6H8L12 12L8 19ZM23 22L27 15L35 28H28Z" />
      </svg>
      PredictX
    </Link>
  )
}
export function Shell({ children }: { children: React.ReactNode }) {
  const { t, lang, choose, errorText } = useLanguage()
  const m = useMarket()
  const pathname = usePathname()
  const pair = pathname.split('/')[2] as Pair
  const selected = m.markets[pair]?.symbol ?? 'ETHUSDT'
  const guide = useRef<HTMLDialogElement>(null)
  const account = useRef<HTMLDialogElement>(null)
  const links = [
    { url: '/markets', label: t('Обзор'), icon: LayoutGrid },
    { url: tradePath(selected), label: t('Терминал'), icon: ChartCandlestick },
    { url: '/rounds', label: t('Раунды'), icon: History },
    { url: '/portfolio', label: t('Портфель'), icon: PieChart },
  ]
  const current = links.find((l) => l.url.split('/')[1] === pathname.split('/')[1])
  const live =
    m.online &&
    m.list.length > 0 &&
    m.list.every((market) => m.now - (market.ticks.at(-1)?.timestamp ?? 0) < 8000)
  return (
    <Context.Provider value={m}>
      <div className="shell">
        <div className="workspace">
          <header>
            <div className="bar">
              <Brand />
              <nav>
                {links.map(({ url, label, icon: Icon }) => (
                  <Link
                    key={url}
                    href={url}
                    aria-current={current?.label === label ? 'page' : undefined}
                  >
                    <Icon size={19} />
                    {label}
                  </Link>
                ))}
              </nav>
              <div className="actions">
                {(!live || !m.demo) && (
                  <div className="status">
                    <i className={live ? 'on' : ''} />
                    <span>{!m.online ? t('Подключение…') : !live ? t('Нет котировок') : 'Sepolia'}</span>
                    <b>{!live ? t('Офлайн') : 'Sepolia'}</b>
                  </div>
                )}
                <div className="language" role="group" aria-label={t('Язык')}>
                  {(['ru', 'en'] as const).map((l) => (
                    <button key={l} lang={l} onClick={() => choose(l)} aria-pressed={l === lang}>
                      {l.toUpperCase()}
                    </button>
                  ))}
                </div>
                <button
                  className="mobileHelp"
                  aria-label={t('Как это работает')}
                  onClick={() => guide.current?.showModal()}
                >
                  <CircleHelp size={20} />
                </button>
                <button
                  className="wallet"
                  disabled={!m.data || m.busy}
                  onClick={() => (m.connected ? account.current?.showModal() : m.login())}
                  title={m.demo ? t('Демосчёт') : t('Кошелёк')}
                >
                  <Wallet size={17} />
                  {m.connected ? <Balance value={m.balance} digits={5} /> : t('Войти')}
                  <ChevronDown size={15} />
                </button>
              </div>
            </div>
          </header>
          <main className={pathname === '/' ? 'landing' : ''}>
            {m.error && (
              <div role="alert">
                {errorText(m.error)}
                <button aria-label={t('Закрыть')} onClick={() => m.setError('')}>
                  <X size={18} />
                </button>
              </div>
            )}
            {!m.data && pathname !== '/' ? (
              <div role="status" className="loading">
                <span /> {t('Соединение с сервером')}{' '}
              </div>
            ) : (
              <div key={pathname} className="scene">
                {children}
              </div>
            )}
          </main>
        </div>
      </div>
      {m.connected && <RoundResults key={m.demo ? 'demo' : m.address} positions={m.positions} />}
      <dialog ref={guide} aria-label={t('Как это работает')}>
        <button className="close" aria-label={t('Закрыть')} onClick={() => guide.current?.close()}>
          <X />
        </button>
        <h2>{t('Как устроены раунды')}</h2>
        <p>
          {' '}
          {t(
            'Выберите рынок и направление. До конца отсчёта можно один раз внести от 0,001 ETH. Сумма поступает в пул следующего раунда.',
          )}{' '}
        </p>
        <p>
          {' '}
          {t('После фиксации начинается наблюдение за ценой. Через')}{' '}
          {m.demo ? t('минуту') : t('пять минут')}{' '}
          {t('цена закрытия определит победителей. Они разделят 97% пула пропорционально вкладам.')}{' '}
        </p>
        <p>
          {' '}
          {t(
            'При ничьей, отмене или отсутствии победителей залоги возвращаются полностью. Получить средства можно в портфеле.',
          )}{' '}
        </p>
        {m.demo && (
          <p>
            {' '}
            {t(
              'Курсы и фоновые позиции смоделированы. У всех трёх рынков один демосчёт в ETH. Счёт хранится в этой вкладке до перезапуска сервера или завершения сессии.',
            )}{' '}
          </p>
        )}
      </dialog>
      <dialog className="accountDialog" ref={account} aria-label={t('Счёт')}>
        <button className="close" aria-label={t('Закрыть')} onClick={() => account.current?.close()}>
          <X />
        </button>
        <h2>{m.demo ? t('Демосчёт') : 'Sepolia'}</h2>
        <p>{m.demo ? t('Доступно для прогнозов') : m.address}</p>
        <h1>
          <Balance value={m.balance} />
        </h1>
        <Link className="primary" href="/portfolio" onClick={() => account.current?.close()}>
          {' '}
          {t('Открыть портфель')} <ArrowUpRight size={18} />
        </Link>
        {!m.demo && (
          <button
            className="inline"
            onClick={() => {
              m.logout()
              account.current?.close()
            }}
          >
            <LogOut size={16} /> {t('Отключить')}{' '}
          </button>
        )}
      </dialog>
    </Context.Provider>
  )
}
