import { useLanguage } from './locale'
import { ArrowDownRight, ArrowUpRight } from 'lucide-react'
import { type Pair, type Round, type Side, type Tick, winner } from '../../shared/market'
import Link from 'next/link'
import { price } from './format'

export const assets = {
  ETHUSDT: { name: 'Ethereum', color: '#94baff' },
  BTCUSDT: { name: 'Bitcoin', color: '#ffad70' },
  SOLUSDT: { name: 'Solana', color: '#80dfbd' },
}
export const code = (s: Pair) => s.slice(0, -4)
export const detailPath = (r: Round) => '/rounds/' + r.symbol + '/' + r.id
export const tradePath = (s: Pair) => '/trade/' + s
export const latest = (ticks: Tick[]) => ticks.at(-1)?.price
export const delta = (ticks: Tick[]) =>
  ticks.length ? ((latest(ticks) ?? 0) / ticks[0].price - 1) * 100 : 0
export const percent = (value: number) =>
  Math.abs(value) < 0.005 ? '0.00%' : (value > 0 ? '+' : '') + value.toFixed(2) + '%'
export function Coin({ s, size = 34 }: { s: Pair; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <circle
        cx="20"
        cy="20"
        r="20"
        fill={s === 'BTCUSDT' ? '#f79b20' : s === 'ETHUSDT' ? '#536dd2' : '#292c38'}
      />
      {s === 'BTCUSDT' ? (
        <path
          fill="white"
          transform="rotate(13 20 20)"
          fillRule="evenodd"
          d="M15 6H18V10H21V6H24V10Q32 12 27 19Q34 26 24 30V34H21V30H18V34H15V30H10V27H13V13H10V10H15ZM18 13V18Q29 18 21 13ZM18 21V27H21Q30 24 21 21Z"
        />
      ) : s === 'ETHUSDT' ? (
        <>
          <path d="M20 4 10 21 20 27 30 21Z M10 23 20 36 30 23 20 29Z" fill="#fff" />
          <path d="M20 4V27L30 21Z M20 29V36L30 23Z" fill="#c2cdf8" />
          <path d="M20 16 10 21 20 27 30 21Z" opacity=".22" />
        </>
      ) : (
        ['#6defbd', '#70addd', '#b292fa'].map((color, i) => (
          <path
            key={i}
            transform={'translate(0 ' + i * 7 + ')'}
            d={i === 1 ? 'M9 10H26L31 15H14Z' : 'M14 10H31L26 15H9Z'}
            fill={color}
          />
        ))
      )}
    </svg>
  )
}
export function Quote({ ticks }: { ticks: Tick[] }) {
  const value = latest(ticks)
  if (!value) return <>···</>
  const current = price(value)
  const prior = ticks.at(-2)?.price
  const previous = prior ? price(prior) : current
  const direction = value > (prior ?? value) ? 'up' : 'down'
  // Align by decimal place, including when a thousands separator appears.
  return (
    <span className="quote" aria-label={current} role="img">
      {current.split('').map((digit, index) => {
        const place = current.length - index
        const changed = previous.at(-place) !== digit && digit !== ',' && digit !== '.'
        return (
          <span key={place + '-' + digit} className={changed ? 'tick-' + direction : undefined}>
            {digit}
          </span>
        )
      })}
    </span>
  )
}
export function Direction({ side }: { side: Side | null }) {
  const { t } = useLanguage()
  return side ? (
    <span className={side === 'UP' ? 'green inline' : 'red inline'}>
      {side === 'UP' ? <ArrowUpRight size={17} /> : <ArrowDownRight size={17} />}
      {side === 'UP' ? t('Рост') : t('Падение')}
    </span>
  ) : (
    <span>{t('Возврат')}</span>
  )
}
export function Results({ rounds }: { rounds: Round[] }) {
  const { t } = useLanguage()
  return (
    <div className="scores">
      {rounds
        .slice(0, 8)
        .reverse()
        .map((r) => (
          <Link
            href={detailPath(r)}
            key={r.id}
            className={winner(r) ?? 'flat'}
            title={t('Разобрать раунд #') + r.id}
            aria-label={
              t('Раунд') +
              ' ' +
              r.id +
              ' ' +
              (winner(r) === 'UP' ? t('рост') : winner(r) === 'DOWN' ? t('падение') : t('возврат'))
            }
          >
            {winner(r) === 'UP' ? (
              <ArrowUpRight size={14} />
            ) : winner(r) === 'DOWN' ? (
              <ArrowDownRight size={14} />
            ) : (
              '='
            )}
          </Link>
        ))}
    </div>
  )
}
export function Range({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const { t } = useLanguage()
  return (
    <div className="seg">
      {[1, 5, 15].map((n) => (
        <button key={n} aria-pressed={n === value} onClick={() => onChange(n)}>
          {n} {t('мин')}{' '}
        </button>
      ))}
    </div>
  )
}
export function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div role="status" className="empty">
      {children}
    </div>
  )
}

export function Spark({ ticks }: { ticks: Tick[] }) {
  const data = ticks.filter((_, i) => i % 4 === 0 || i === ticks.length - 1).map((t) => t.price)
  const high = Math.max(...data),
    low = Math.min(...data)
  const path = data
    .map(
      (p, i) =>
        (i * 108) / Math.max(1, data.length - 1) +
        ',' +
        (34 - (30 * (p - low)) / Math.max(0.001, high - low)),
    )
    .join(' ')
  return (
    <svg aria-hidden="true" viewBox="0 0 108 38" className={delta(ticks) >= 0 ? 'green' : 'red'}>
      <polyline
        stroke="currentColor"
        strokeLinejoin="round"
        strokeWidth="1.7"
        fill="none"
        points={path}
      />
    </svg>
  )
}
