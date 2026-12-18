'use client'
import { useLanguage } from '../locale'
import { useState, useMemo } from 'react'
import Link from 'next/link'
import { parseEther } from 'viem'
import { ArrowUpRight, ChartNoAxesCombined, CircleCheck, LockKeyhole } from 'lucide-react'
import { payout, type Position } from '../../../shared/market'
import { Balance } from '../round-results'
import { ResultsCalendar, dayOf } from './calendar'
import { useSession } from '../shell'
import { Chart } from '../chart'
import { eth, time, price, remaining } from '../format'
import { Coin, code, Direction, Empty, detailPath, tradePath } from '../ui'

function InPlay({ open }: { open: Position[] }) {
  const { t } = useLanguage()
  const [index, select] = useState(0)
  const { markets, now } = useSession()
  const p = open[index] ?? open[0]
  const r = p.round
  const ticks = markets[r.symbol]?.ticks.slice(-90) ?? []
  const diff = r.lockPrice && ticks.length ? ticks.at(-1)!.price - r.lockPrice : null
  return (
    <section className="surface profit inPlay">
      <div className="between">
        <h2>
          {code(r.symbol)} #{r.id}
        </h2>
        {open.length > 1 ? (
          <select
            aria-label={t('Активный прогноз')}
            value={open.indexOf(p)}
            onChange={(e) => select(Number(e.target.value))}
          >
            {open.map((row, i) => (
              <option key={row.round.symbol + row.round.id} value={i}>
                {code(row.round.symbol)} #{row.round.id}
              </option>
            ))}
          </select>
        ) : (
          <Direction side={p.side} />
        )}
      </div>
      <div className="between">
        {diff === null ? (
          <span>
            {t('До фиксации')} {remaining(r.lock - now)}
          </span>
        ) : (
          <span>
            {t('До закрытия')} {remaining(r.close - now)}
          </span>
        )}
        {diff !== null && (
          <b className={diff < 0 ? 'red' : 'green'}>
            {diff > 0 ? '+' : ''}
            {price(diff)} USDT
          </b>
        )}
        {open.length > 1 && <Direction side={p.side} />}
      </div>
      <Chart
        lines={[{ name: code(r.symbol), color: 'var(--accent)', ticks }]}
        label={t('Цена актива открытой позиции')}
        height={160}
        lock={r.lockPrice ? { price: r.lockPrice, at: r.lock } : undefined}
      />
    </section>
  )
}
function Profit({ closed }: { closed: Position[] }) {
  const { t } = useLanguage()
  let profit = 0n
  const series = [{ v: 0n, label: t('Начало') }]
  for (const p of closed.slice().sort((a, b) => a.round.close - b.round.close)) {
    profit += (payout(p) ?? 0n) - parseEther(p.amount)
    series.push({ v: profit, label: code(p.round.symbol) + ' #' + p.round.id })
  }
  const [focus, choose] = useState<number>()
  const points = series.map((t) => Number(t.v))
  const low = Math.min(...points),
    high = Math.max(...points)
  const x = (i: number) => (i * 700) / (series.length - 1 || 1)
  const y = (n: number) => (high === low ? 96 : 174 - ((n - low) * 150) / (high - low))
  const end = series[focus ?? -1] ?? series.at(-1)!
  const color = profit >= 0 ? 'var(--up)' : 'var(--down)'
  return (
    <section className="surface profit">
      <div className="between">
        <h2>{t('Накопленный результат')}</h2>
        <ChartNoAxesCombined size={20} />
      </div>
      {closed.length ? (
        <>
          <div className="between">
            <strong style={{ color: end.v >= 0n ? 'var(--up)' : 'var(--down)' }}>
              {end.v > 0n ? '+' : ''}
              {eth(end.v, 6)} ETH
            </strong>
            <span>{end.label}</span>
          </div>
          <svg
            width="100%"
            height="188"
            viewBox="0 0 700 190"
            preserveAspectRatio="none"
            role="img"
            aria-label={t('Прибыль по закрытым позициям')}
            onPointerLeave={() => choose(undefined)}
            onPointerMove={(e) =>
              choose(
                Math.round(
                  ((e.clientX - e.currentTarget.getBoundingClientRect().left) /
                    e.currentTarget.clientWidth) *
                    (series.length - 1),
                ),
              )
            }
          >
            <path d={'M0 ' + y(0) + 'H700'} stroke="#71757c" strokeDasharray="5 4" />
            <polyline
              points={points.map((n, i) => x(i) + ',' + y(n)).join(' ')}
              stroke={color}
              fill="none"
              strokeWidth="3"
              strokeLinejoin="round"
            />
            {points.map((n, i) => (
              <circle key={i} cx={x(i)} cy={y(n)} r={i === focus ? 7 : 4} fill={color} />
            ))}
          </svg>
        </>
      ) : (
        <Empty>{t('График появится после первого закрытого прогноза.')}</Empty>
      )}
    </section>
  )
}

function Personal({ p }: { p: Position }) {
  const { t } = useLanguage()
  const m = useSession()
  const reward = payout(p),
    r = p.round
  return (
    <div className="personal">
      <Link href={reward === null ? tradePath(r.symbol) : detailPath(r)} className="inline">
        <Coin s={r.symbol} size={24} />
        {code(r.symbol)} #{r.id}
      </Link>
      <Direction side={p.side} />
      <span>{p.amount} ETH</span>
      <span>
        {reward === null
          ? (r.status === 'ACTIVE' ? t('Принят') : t('В игре')) + ' ' + t('· до') + ' ' + time(r.close)
          : reward === 0n
            ? t('Проигрыш')
            : (p.claimed ? t('Получено') + ' ' : t('К получению') + ' ') + eth(reward, 6) + ' ETH'}
      </span>
      {!!reward && !p.claimed ? (
        <button className="claim" disabled={m.busy || !m.online} onClick={() => m.send(r.symbol, r.id)}>
          {' '}
          {t('Получить')}{' '}
        </button>
      ) : (
        <Link className="inline" href={reward === null ? tradePath(r.symbol) : detailPath(r)}>
          {reward === null ? t('Терминал') : t('Разбор')}
          <ArrowUpRight size={15} />
        </Link>
      )}
    </div>
  )
}

export default function Portfolio() {
  const { t } = useLanguage()
  const m = useSession()
  const [filter, select] = useState(0)
  const [day, setDay] = useState<number | null>(null)
  const closed = useMemo(() => m.positions.filter((p) => payout(p) !== null), [m.positions])
  const open = m.positions.filter((p) => payout(p) === null)
  const due = closed.filter((p) => !p.claimed && payout(p))
  const cost = closed.reduce((v, p) => v + parseEther(p.amount), 0n)
  const net = closed.reduce((v, p) => v + (payout(p) ?? 0n), 0n) - cost
  const decided = closed.filter((p) => p.round.status === 'RESOLVED')
  const wins = decided.filter((p) => payout(p)).length
  const rows =
    day !== null
      ? closed.filter((p) => dayOf(p.round.close) === day)
      : filter === 1
        ? open
        : filter === 3
          ? due
          : filter === 2
            ? closed
            : m.positions
  return (
    <>
      <div className="pageTitle">
        <h1>{t('Портфель')}</h1>
        <Link href="/markets" className="accentLink">
          {' '}
          {t('Выбрать рынок')} <ArrowUpRight size={16} />
        </Link>
      </div>
      <div className="portfolio">
        <section className="surface summary">
          <small>{m.demo ? t('Доступно на демосчёте') : t('Доступно в кошельке')}</small>
          <strong>
            <Balance value={m.balance} />
          </strong>
          <dl>
            <dt className="inline">
              <LockKeyhole size={15} />
              {t('В раундах')}{' '}
            </dt>
            <dd>{eth(open.reduce((v, p) => v + parseEther(p.amount), 0n))} ETH</dd>
            <dt className="inline">
              <CircleCheck size={15} />
              {t('К получению')}{' '}
            </dt>
            <dd>
              {eth(
                due.reduce((v, p) => v + (payout(p) ?? 0n), 0n),
                6,
              )}{' '}
              ETH
            </dd>
            <dt>{t('Побед')}</dt>
            <dd>{decided.length ? wins + ' ' + t('из') + ' ' + decided.length : t('Нет данных')}</dd>
            <dt>{t('Доходность (ROI)')}</dt>
            <dd>{cost ? Number((net * 10000n) / cost) / 100 + '%' : t('Нет данных')}</dd>
          </dl>
        </section>
        {!closed.length && open.length ? <InPlay open={open} /> : <Profit closed={closed} />}
      </div>
      <ResultsCalendar
        closed={closed}
        selected={day}
        choose={(date) => {
          setDay(date)
          select(date === null ? 0 : 2)
        }}
      />
      <div className="sectionHead filters">
        <h2>{t('Мои позиции')}</h2>
        <div className="seg">
          {[t('Все'), t('Активные'), t('Закрытые'), t('Выплаты')].map((f, i) => (
            <button
              key={f}
              aria-pressed={filter === i}
              onClick={() => {
                setDay(null)
                select(i)
              }}
            >
              {f}
            </button>
          ))}
        </div>
      </div>
      <section className="surface historyList">
        {rows.map((p) => (
          <Personal key={p.round.symbol + p.round.id} p={p} />
        ))}
        {!rows.length && (
          <Empty>
            {m.connected ? (
              t('Здесь пока нет позиций.')
            ) : (
              <button onClick={m.login}>{t('Войти через кошелёк')}</button>
            )}
          </Empty>
        )}
      </section>
    </>
  )
}
