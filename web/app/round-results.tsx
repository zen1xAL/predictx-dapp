'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { parseEther } from 'viem'
import { ArrowUpRight, Check, RotateCcw, X } from 'lucide-react'
import { payout, type Position } from '../../shared/market'
import { eth } from './format'
import { useLanguage } from './locale'
import { code, detailPath } from './ui'

const positionKey = (p: Position) => p.round.symbol + ':' + p.round.id

// A settlement makes the payout claimable. Only a confirmed claim credits the wallet.
export function RoundResults({ positions }: { positions: Position[] }) {
  const { t } = useLanguage()
  const previous = useRef<Position[]>([])
  const [events, show] = useState<Position[]>([])
  const [reading, hold] = useState(false)
  useEffect(() => {
    const prior = new Map(previous.current.map((p) => [positionKey(p), p]))
    previous.current = positions
    const updates = positions.filter((p) => {
      const old = prior.get(positionKey(p))
      return old && payout(p) !== null && (payout(old) === null || (!old.claimed && p.claimed))
    })
    if (updates.length) {
      const changed = new Set(updates.map(positionKey))
      show((list) => [...updates, ...list.filter((p) => !changed.has(positionKey(p)))])
    }
  }, [positions])
  useEffect(() => {
    if (!events.length || reading) return
    const timer = setTimeout(() => show([]), 10500)
    return () => clearTimeout(timer)
  }, [events, reading])
  if (!events.length) return null
  return (
    <aside
      className="results"
      aria-label={t('Результаты раундов')}
      onFocus={() => hold(true)}
      onBlur={() => hold(false)}
      onPointerEnter={() => hold(true)}
      onPointerLeave={() => hold(false)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          hold(false)
          show([])
        }
      }}
    >
      <div role="status" aria-live="polite">
        {events.map((p) => {
          const reward = payout(p)
          if (reward === null) return null
          const refund = p.round.status === 'CANCELLED'
          const change = p.claimed ? reward : reward - parseEther(p.amount)
          const Icon = p.claimed || (reward > 0n && !refund) ? Check : refund ? RotateCcw : X
          const title = p.claimed
            ? t('Выплата получена')
            : refund
              ? t('Возврат')
              : reward
                ? t('Прогноз верный')
                : t('Прогноз не сбылся')
          return (
            <div key={positionKey(p) + String(p.claimed)} className="roundResult">
              <span className={'outcome ' + (change > 0n ? 'green' : change < 0n ? 'red' : 'muted')}>
                <Icon size={19} />
              </span>
              <div>
                <small>
                  {code(p.round.symbol)} · {t('Раунд')} #{p.round.id}
                </small>
                <b>{title}</b>
                <div className={change > 0n ? 'green' : change < 0n ? 'red' : 'muted'}>
                  {change > 0n ? '+' : ''}
                  {eth(change, 6)} ETH
                </div>
                {reward > 0n && !p.claimed && (
                  <small>
                    {t('К получению')} {eth(reward, 6)} ETH
                  </small>
                )}
                <Link
                  href={reward > 0n && !p.claimed ? '/portfolio' : detailPath(p.round)}
                  className="accentLink"
                  onClick={() => {
                    hold(false)
                    show([])
                  }}
                >
                  {reward > 0n && !p.claimed ? t('Открыть портфель') : t('Разбор')}
                  <ArrowUpRight size={15} />
                </Link>
              </div>
            </div>
          )
        })}
      </div>
      <button
        type="button"
        className="close"
        aria-label={t('Закрыть')}
        onClick={() => {
          hold(false)
          show([])
        }}
      >
        <X size={17} />
      </button>
    </aside>
  )
}

export function Balance({ value, digits = 6 }: { value: string | undefined; digits?: number }) {
  const prev = useRef(value)
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const before = prev.current
    prev.current = value
    if (!value || !before || value === before || matchMedia('(prefers-reduced-motion: reduce)').matches)
      return
    const color = parseEther(value) > parseEther(before) ? 'var(--up)' : 'var(--down)'
    const pulse = ref.current?.animate(
      [{ color, transform: 'translateY(-3px)' }, { color, offset: 0.4 }, { transform: 'translateY(0)' }],
      { duration: 780, easing: 'ease-out' },
    )
    return () => pulse?.cancel()
  }, [value])
  return (
    <span ref={ref} className="balanceValue">
      {value === undefined ? '···' : eth(value, digits)} ETH
    </span>
  )
}
