'use client'

import { useMemo, useState } from 'react'
import { parseEther } from 'viem'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { payout, type Position, winner } from '../../../shared/market'
import { eth } from '../format'
import { useLanguage } from '../locale'

// Build local civil dates directly. UTC slicing and 24-hour offsets can shift a close into another day.
export function dayOf(timestamp: number) {
  const d = new Date(timestamp)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

function monthOf(timestamp: number, offset = 0) {
  const d = new Date(timestamp)
  return new Date(d.getFullYear(), d.getMonth() + offset, 1).getTime()
}

function totals(positions: Position[]) {
  let won = 0,
    lost = 0,
    refunds = 0,
    net = 0n
  for (const p of positions) {
    const reward = payout(p)
    if (reward === null) continue
    net += reward - parseEther(p.amount)
    const outcome = winner(p.round)
    if (!outcome) refunds++
    else if (outcome === p.side) won++
    else lost++
  }
  return {
    won,
    lost,
    refunds,
    net,
    accuracy: won + lost ? Math.round((won * 1000) / (won + lost)) / 10 : null,
  }
}

interface CalendarProps {
  closed: Position[]
  selected: number | null
  choose: (date: number | null) => void
}

export function ResultsCalendar({ closed, selected, choose }: CalendarProps) {
  const { t, lang } = useLanguage()
  const locale = lang === 'ru' ? 'ru-RU' : 'en-GB'
  const [month, setMonth] = useState(() => monthOf(Date.now()))
  const next = monthOf(month, 1)
  const days = new Date(next - 1).getDate()
  const offset = (new Date(month).getDay() + 6) % 7
  const { monthStats, byDay } = useMemo(() => {
    const monthRows = closed.filter((p) => p.round.close >= month && p.round.close < next)
    const byDay = new Map<number, Position[]>()
    for (const p of monthRows) {
      const key = dayOf(p.round.close)
      const list = byDay.get(key) ?? []
      list.push(p)
      byDay.set(key, list)
    }
    return {
      monthStats: totals(monthRows),
      byDay: new Map(Array.from(byDay, ([day, list]) => [day, totals(list)])),
    }
  }, [closed, month, next])
  const { won, lost, refunds, net, accuracy } =
    selected === null ? monthStats : (byDay.get(selected) ?? totals([]))
  const monthTitle = new Date(month).toLocaleDateString(locale, { month: 'long', year: 'numeric' })
  const dateText = useMemo(() => new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format, [locale])
  const weekdays = useMemo(() => {
    const short = new Intl.DateTimeFormat(locale, { weekday: 'short' })
    return Array.from({ length: 7 }, (_, i) => short.format(new Date(2024, 0, 1 + i)))
  }, [locale])
  const today = dayOf(Date.now())
  function move(to: number) {
    choose(null)
    setMonth(to)
  }
  return (
    <section className="activity" aria-label={t('Календарь результатов')}>
      <div className="calendar">
        <div className="between">
          <h2>{t('Календарь результатов')}</h2>
          <div className="monthPicker inline">
            <button aria-label={t('Предыдущий месяц')} onClick={() => move(monthOf(month, -1))}>
              <ChevronLeft size={17} />
            </button>
            <button
              className="monthLabel"
              title={t('Текущий месяц')}
              onClick={() => move(monthOf(today))}
            >
              {monthTitle}
            </button>
            <button aria-label={t('Следующий месяц')} disabled={next > today} onClick={() => move(next)}>
              <ChevronRight size={17} />
            </button>
          </div>
        </div>
        <div className="days">
          {weekdays.map((name) => (
            <span key={name}>{name}</span>
          ))}
          {Array.from({ length: days }, (_, i) => {
            const date = new Date(month)
            date.setDate(i + 1)
            const stamp = date.getTime()
            const items = byDay.get(stamp)
            const value = items?.net ?? null
            const description =
              dateText(stamp) +
              (value === null ? '' : ' · ' + (value > 0n ? '+' : '') + eth(value, 6) + ' ETH')
            return (
              <button
                key={stamp}
                disabled={!items}
                style={!i ? { gridColumnStart: offset + 1 } : undefined}
                title={description}
                aria-label={description}
                aria-current={stamp === today ? 'date' : undefined}
                aria-pressed={selected === stamp}
                className={value === null ? '' : value > 0n ? 'gain' : value < 0n ? 'loss' : 'flat'}
                onClick={() => choose(selected === stamp ? null : stamp)}
              >
                {i + 1}
              </button>
            )
          })}
        </div>
      </div>
      <div className="accuracy" aria-live="polite">
        <div className="between">
          <h2>{t('Точность прогнозов')}</h2>
          {selected !== null ? (
            <button className="inline dateFilter" onClick={() => choose(null)}>
              {dateText(selected)} <X size={15} />
            </button>
          ) : (
            <span className="muted monthLabel">{monthTitle}</span>
          )}
        </div>
        <div className="record">
          <div className="dial">
            <svg viewBox="0 0 120 120" aria-hidden="true">
              <circle
                cx="60"
                cy="60"
                r="52"
                stroke={accuracy === null ? 'var(--lift)' : 'var(--down)'}
              />
              {accuracy !== null && (
                <circle
                  key={accuracy}
                  cx="60"
                  cy="60"
                  r="52"
                  pathLength="100"
                  stroke="var(--up)"
                  strokeDasharray={accuracy + ' 100'}
                />
              )}
            </svg>
            <strong>{accuracy === null ? '···' : accuracy.toLocaleString(locale) + '%'}</strong>
          </div>
          <dl>
            <dt>{t('Верно')}</dt>
            <dd className="green">{won}</dd>
            <dt>{t('Ошибки')}</dt>
            <dd className="red">{lost}</dd>
            <dt>{t('Возвраты')}</dt>
            <dd>{refunds}</dd>
            <dt>{t('Чистый результат')}</dt>
            <dd className={net > 0n ? 'green' : net < 0n ? 'red' : ''}>
              {net > 0n ? '+' : ''}
              {eth(net, 6)} ETH
            </dd>
          </dl>
        </div>
        <small>
          {!byDay.size
            ? t('В этом месяце нет завершённых прогнозов.')
            : t('Возвраты не влияют на точность. Выберите день для просмотра позиций.')}
        </small>
      </div>
    </section>
  )
}
