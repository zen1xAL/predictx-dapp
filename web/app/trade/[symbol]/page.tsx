'use client'
import { useLanguage } from '../../locale'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useState, useEffect, useRef } from 'react'
import {
  ChartCandlestick,
  ChartLine,
  LockKeyhole,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  Radio,
} from 'lucide-react'
import { type Pair, type Snapshot, winner, split } from '../../../../shared/market'
import { useSession } from '../../shell'
import {
  assets,
  Coin,
  code,
  delta,
  Direction,
  Empty,
  percent,
  Quote,
  tradePath,
  detailPath,
  Range,
} from '../../ui'
import { eth, price, remaining, time } from '../../format'
import { Chart } from '../../chart'
import { Order } from '../../order'

const settingsKey = 'predictx.chart'
function chartSettings() {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(settingsKey) ?? 'null')
    if (
      saved &&
      typeof saved === 'object' &&
      'minutes' in saved &&
      'candles' in saved &&
      typeof saved.minutes === 'number' &&
      Number.isInteger(saved.minutes) &&
      saved.minutes >= 1 &&
      saved.minutes <= 20 &&
      typeof saved.candles === 'boolean'
    ) {
      return { minutes: saved.minutes, candles: saved.candles }
    }
  } catch {
    /* Private browsing or an invalid entry. */
  }
  return { minutes: 5, candles: false }
}

// Keep the newest quote anchored at the right edge while changing the time window.
function ZoomChart({
  market,
  minutes,
  candles,
  expanded,
}: {
  market: Snapshot
  minutes: number
  candles: boolean
  expanded: boolean
}) {
  const { t } = useLanguage()
  const target = minutes * 60
  const [count, setCount] = useState(target)
  const current = useRef(target)
  useEffect(() => {
    const start = current.current
    if (start === target) return
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    let frame = 0
    const began = performance.now()
    const step = (now: number) => {
      const p = reduced.matches || document.hidden ? 1 : Math.max(0, Math.min(1, (now - began) / 280))
      current.current = Math.round(start * (target / start) ** (1 - (1 - p) ** 3))
      setCount(current.current)
      if (p < 1) frame = requestAnimationFrame(step)
    }
    step(began)
    return () => cancelAnimationFrame(frame)
  }, [target])
  const round = market.locked
  return (
    <Chart
      lines={[{ name: code(market.symbol), color: 'var(--accent)', ticks: market.ticks.slice(-count) }]}
      height={expanded ? Math.max(245, window.innerHeight - 340) : 326}
      lock={round?.lockPrice ? { price: round.lockPrice, at: round.lock } : undefined}
      candles={candles}
      label={code(market.symbol) + ' ' + t('/ USDT за') + ' ' + minutes + ' ' + t('мин')}
    />
  )
}

function Instrument({ l }: { l: Snapshot }) {
  const { t } = useLanguage()
  const m = useSession()
  const [{ minutes, candles }, setChart] = useState(chartSettings)
  const range = (value: number) => setChart((prev) => ({ ...prev, minutes: value }))
  const select = (value: boolean) => setChart((prev) => ({ ...prev, candles: value }))
  const zoomIn = () => range(Math.max(1, Math.floor(minutes / 2)))
  const zoomOut = () => range(Math.min(20, minutes * 2))
  useEffect(() => {
    try {
      localStorage.setItem(settingsKey, JSON.stringify({ minutes, candles }))
    } catch {
      /* Preferences remain in memory. */
    }
  }, [minutes, candles])
  const [expanded, expand] = useState(false)
  const { locked: r, ticks, symbol: s } = l
  const current = ticks.slice(-minutes * 60),
    move = delta(current)
  const prices = current.map((t) => t.price)
  const lock = r?.lockPrice ? { price: r.lockPrice, at: r.lock } : undefined
  const change = lock && current.length ? current.at(-1)!.price - lock.price : null
  return (
    <section
      className={'surface graph ' + (expanded ? 'expanded' : '')}
      onKeyDown={(e) => {
        if (e.key === 'Escape') expand(false)
        if (e.ctrlKey || e.metaKey || e.altKey) return
        if (e.key === '+' || e.key === '=') zoomIn()
        if (e.key === '-') zoomOut()
      }}
    >
      <div className="tradeTitle">
        <Coin s={s} size={40} />
        <div>
          <h1>
            {code(s)}
            <span>/USDT</span>
          </h1>
          <small>{assets[s].name}</small>
        </div>
        <div className="spot">
          <b>
            <Quote ticks={ticks} />
          </b>
          <span className={move >= 0 ? 'green' : 'red'}>
            {percent(move)} {t('за')} {minutes} {t('мин')}{' '}
          </span>
        </div>
        {prices.length > 0 && (
          <div className="hiLo">
            <small>{t('Мин. / макс.')}</small>
            {price(Math.min(...prices))} / {price(Math.max(...prices))}
          </div>
        )}
      </div>
      <div className="instruments between">
        <Range value={minutes} onChange={range} />
        <div className="tools">
          <button
            title={t('Уменьшить масштаб')}
            disabled={minutes >= 20}
            onClick={zoomOut}
            aria-keyshortcuts="-"
          >
            <Minus />
          </button>
          <button
            title={t('Увеличить масштаб')}
            disabled={minutes <= 1}
            onClick={zoomIn}
            aria-keyshortcuts="+"
          >
            <Plus />
          </button>
          <button title={t('Линия')} aria-pressed={!candles} onClick={() => select(false)}>
            <ChartLine />
          </button>
          <button title={t('Свечи')} aria-pressed={candles} onClick={() => select(true)}>
            <ChartCandlestick />
          </button>
          <button title={expanded ? t('Свернуть') : t('Развернуть')} onClick={() => expand(!expanded)}>
            {expanded ? <Minimize2 /> : <Maximize2 />}
          </button>
        </div>
      </div>
      <ZoomChart market={l} minutes={minutes} candles={candles} expanded={expanded} />
      <div className="liveRound" key={r?.id}>
        <div>
          <small className="inline">
            <Radio size={16} /> {t('В игре')}{' '}
          </small>
          <b>#{r?.id ?? '···'}</b>
        </div>
        <div>
          <small className="inline">
            <LockKeyhole size={14} /> {t('Фиксация')}{' '}
          </small>
          <b>{lock ? price(lock.price) : '···'}</b>
        </div>
        <div>
          <small>{t('Изменение')}</small>
          <b className={change !== null && change < 0 ? 'red' : 'green'}>
            {change === null ? '···' : (change > 0 ? '+' : '') + price(change)}
          </b>
        </div>
        <div>
          <small>{t('До закрытия')}</small>
          <b>{r ? remaining(r.close - m.now) : '···'}</b>
        </div>
      </div>
    </section>
  )
}

export default function Trade() {
  const { t } = useLanguage()
  const { symbol } = useParams<{ symbol: Pair }>()
  const m = useSession()
  const l = m.markets[symbol]
  if (!l)
    return (
      <Empty>
        {' '}
        {t('Рынок недоступен.')} <Link href="/markets">{t('К обзору')}</Link>
      </Empty>
    )
  return (
    <>
      <div className="pairs">
        {m.list.map((item) => (
          <Link
            href={tradePath(item.symbol)}
            key={item.symbol}
            aria-current={item.symbol === symbol ? 'page' : undefined}
          >
            <Coin s={item.symbol} size={21} />
            {code(item.symbol)}
            <span>/USDT</span>
          </Link>
        ))}
      </div>
      <div className="terminal">
        <Instrument l={l} />
        {l.active ? (
          <Order key={l.active.id} round={l.active} market={m} />
        ) : (
          <Empty>{t('Ожидаем открытия раунда')}</Empty>
        )}
      </div>
      <div className="sectionHead">
        <h2>{t('Завершённые раунды')}</h2>
        <Link href={'/rounds?market=' + symbol}>
          {t('Архив')} {code(symbol)}
        </Link>
      </div>
      <div className="surface historyList">
        {l.history.slice(0, 5).map((r) => (
          <Link key={r.id} href={detailPath(r)} className="tradeHistory">
            <b>#{r.id}</b>
            <span>{time(r.close)}</span>
            <span>
              {r.lockPrice ? price(r.lockPrice) : '···'} → {r.closePrice ? price(r.closePrice) : '···'}
            </span>
            <span>{eth(split(r).pool)} ETH</span>
            <Direction side={winner(r)} />
          </Link>
        ))}
      </div>
    </>
  )
}
