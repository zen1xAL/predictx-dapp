'use client'
import { useLanguage } from '../locale'
import { useState } from 'react'
import { ArrowUpRight, ChevronRight, Play, ArrowRight, Clock3 } from 'lucide-react'
import Link from 'next/link'
import { split, type Pair, type Snapshot, winner } from '../../../shared/market'
import { useSession } from '../shell'
import {
  assets,
  Spark,
  code,
  Coin,
  delta,
  detailPath,
  Direction,
  percent,
  Quote,
  Range,
  tradePath,
  Results,
} from '../ui'
import { eth, remaining, time } from '../format'
import { PoolFlow } from '../pool-flow'
import { Chart } from '../chart'

function Comparison({ list }: { list: Snapshot[] }) {
  const { t } = useLanguage()
  const [minutes, setRange] = useState(5)
  const [hidden, hide] = useState<Pair[]>([])
  const lines = list.map(({ symbol, ticks }) => ({
    s: symbol,
    name: code(symbol),
    color: assets[symbol].color,
    ticks: ticks.slice(-minutes * 60),
  }))
  const visible = lines.filter((l) => !hidden.includes(l.s))
  return (
    <section className="compare">
      <div className="between">
        <h2>{t('Динамика цен')}</h2>
        <Range value={minutes} onChange={setRange} />
      </div>
      <div className="legend">
        {lines.map(({ s, color, ticks, name }) => (
          <button
            key={s}
            aria-pressed={!hidden.includes(s)}
            onClick={() =>
              hide(
                hidden.includes(s)
                  ? hidden.filter((k) => k !== s)
                  : visible.length > 1
                    ? [...hidden, s]
                    : [],
              )
            }
          >
            <i style={{ background: color }} />
            {name} <span>{percent(delta(ticks))}</span>
          </button>
        ))}
      </div>
      <Chart
        label={t('Сравнение изменения цен в процентах')}
        lines={visible.length ? visible : lines}
        compare
        height={244}
      />
    </section>
  )
}

function Sentiment({ list }: { list: Snapshot[] }) {
  const { t } = useLanguage()
  const [pair, select] = useState('')
  const { now, online } = useSession()
  const pool = list.reduce(
    (v, l) => {
      if ((!pair || l.symbol === pair) && l.active && l.active.lock > now) {
        v.ready = true
        const p = split(l.active)
        v.up += p.up
        v.down += p.down
      }
      return v
    },
    { up: 0n, down: 0n, ready: false },
  )
  return (
    <section className="sentiment">
      <div className="between">
        <h2>{t('Прогнозы')}</h2>
        <select
          aria-label={t('Рынок для распределения')}
          value={pair}
          onChange={(e) => select(e.target.value)}
        >
          <option value="">{t('Все рынки')}</option>
          {list.map((l) => (
            <option key={l.symbol} value={l.symbol}>
              {code(l.symbol)}
            </option>
          ))}
        </select>
      </div>
      <PoolFlow market={pair} up={pool.up} down={pool.down} ready={online && pool.ready} />
    </section>
  )
}

export default function Markets() {
  const { t } = useLanguage()
  const { list, now } = useSession()
  const [sort, change] = useState('default')
  const rows = list.map((l) => ({
    ...l,
    move: delta(l.ticks.slice(-300)),
    pool: l.active ? split(l.active).pool : 0n,
  }))
  if (sort === 'pool') rows.sort((a, b) => Number(b.pool - a.pool))
  if (sort === 'move') rows.sort((a, b) => b.move - a.move)
  const recent = list
    .flatMap((l) => l.history)
    .sort((a, b) => b.close - a.close)
    .slice(0, 3)
  return (
    <>
      <div className="pageTitle">
        <h1>{t('Обзор рынков')}</h1>
        <Link className="accentLink" href={tradePath('ETHUSDT')}>
          {' '}
          {t('Открыть терминал')} <ArrowUpRight size={17} />
        </Link>
      </div>
      <div className="overview">
        <Comparison list={list} />
        <Sentiment list={list} />
      </div>
      <div className="sectionHead">
        <h2>
          {' '}
          {t('Активные рынки')} <small>{list.length}</small>
        </h2>
        <select
          aria-label={t('Сортировка рынков')}
          value={sort}
          onChange={(e) => change(e.target.value)}
        >
          <option value="default">{t('По умолчанию')}</option>
          <option value="pool">{t('По объёму пула')}</option>
          <option value="move">{t('По изменению')}</option>
        </select>
      </div>
      <section className="surface marketRows">
        <div className="assetRow captions">
          <span>{t('Актив')}</span>
          <span>{t('Цена, USDT')}</span>
          <span>{t('За 5 мин')}</span>
          <span>{t('Динамика')}</span>
          <span>{t('Пул, ETH')}</span>
          <span>{t('Исходы раундов')}</span>
          <span>{t('До старта')}</span>
        </div>
        {rows.map((l) => (
          <div className="assetRow" key={l.symbol}>
            <Link className="instrument" href={tradePath(l.symbol)}>
              <Coin s={l.symbol} />
              <div>
                <b>{assets[l.symbol].name}</b>
                <small>{code(l.symbol)}/USDT</small>
              </div>
            </Link>
            <strong>
              <Quote ticks={l.ticks} />
            </strong>
            <span className={l.move >= 0 ? 'green' : 'red'}>{percent(l.move)}</span>
            <Spark ticks={l.ticks.slice(-300)} />
            <span>{eth(l.pool, 3)}</span>
            <Results rounds={l.history} />
            <span className="inline">
              <Clock3 size={15} />
              {l.active ? remaining(l.active.lock - now) : '···'}
            </span>
            <Link
              className="go"
              href={tradePath(l.symbol)}
              aria-label={t('Открыть') + ' ' + code(l.symbol)}
            >
              <ChevronRight size={18} />
            </Link>
          </div>
        ))}
      </section>
      <div className="sectionHead">
        <h2>{t('Последние раунды')}</h2>
        <Link href="/rounds" className="inline">
          {' '}
          {t('Весь архив')} <ArrowRight size={16} />
        </Link>
      </div>
      <div className="recents">
        {recent.map((r) => (
          <Link className="recent surface" href={detailPath(r)} key={r.symbol + r.id}>
            <Coin s={r.symbol} size={28} />
            <div>
              <b>
                {code(r.symbol)} #{r.id}
              </b>
              <small>{time(r.close)}</small>
            </div>
            <Direction side={winner(r)} />
            <Play size={16} />
          </Link>
        ))}
      </div>
    </>
  )
}
