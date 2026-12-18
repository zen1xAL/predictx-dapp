import { useLanguage } from './locale'
import { useState } from 'react'
import { ArrowUpRight, ArrowDownRight, Clock3, Check } from 'lucide-react'
import Link from 'next/link'
import { parseEther } from 'viem'
import { type Round, type Side, split, stake } from '../../shared/market'
import { type Session } from './shell'
import { Direction, code } from './ui'
import { remaining, time, eth } from './format'
export function Order({ market: m, round: r }: { market: Session; round: Round }) {
  const { t } = useLanguage()
  const [amount, setAmount] = useState('0.05')
  const [side, choose] = useState<Side>('UP')
  const { pool, up, down, ratio } = split(r)
  const value = stake(amount.replace(',', '.'))
  const position = m.positions.find((p) => p.round.symbol === r.symbol && p.round.id === r.id)
  const left = Math.max(0, r.lock - m.now)
  const insufficient = value && m.balance && value > parseEther(m.balance)
  function estimate(s: Side) {
    const v = position ? 0n : (value ?? 0n)
    const total = pool + v,
      winners = (s === 'UP' ? up : down) + v
    return winners ? ((total - (total * 3n) / 100n) * 10n ** 18n) / winners : 0n
  }
  const estimateWei = value ? (value * estimate(side)) / 10n ** 18n : 0n
  return (
    <section className="surface order">
      <div className="flex justify-between items-center">
        <h2>
          {' '}
          {t('Прогноз')} {code(r.symbol)} <span>#{r.id}</span>
        </h2>
        <span className="count num" title={t('До конца приёма прогнозов')}>
          <Clock3 size={16} />
          {remaining(left)}
        </span>
      </div>
      <p className="muted">{t('До фиксации цены следующего раунда')}</p>
      <div className="progress">
        <div style={{ width: (100 * left) / (r.lock - r.start) + '%' }} />
      </div>
      <div className="pair">
        <span>{t('Общий пул')}</span>
        <strong>{eth(pool)} ETH</strong>
      </div>
      <div className="ratio">
        <div style={{ width: ratio + '%' }} />
        <div style={{ width: 100 - ratio + '%' }} />
      </div>
      <div className="flex justify-between text-sm">
        <span className="green">
          {t('Рост')} {ratio.toFixed(1)}%
        </span>
        <span className="red">
          {(100 - ratio).toFixed(1)}
          {t('% Падение')}
        </span>
      </div>
      {position ? (
        <div className="accepted">
          <Check size={28} />
          <h2>{t('Прогноз принят')}</h2>
          <p>
            <Direction side={position.side} /> · {position.amount} ETH
          </p>
          <p>
            {' '}
            {t('Цена зафиксируется в')} {time(r.lock)}.<br /> {t('Результат в')} {time(r.close)}.
          </p>
          <Link className="accentLink" href="/portfolio">
            {' '}
            {t('Мои позиции')} <ArrowUpRight size={16} />
          </Link>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!m.connected) void m.login()
            else if (value) void m.send(r.symbol, r.id, { side, amount: amount.replace(',', '.') })
          }}
        >
          <div className="choices grid grid-cols-2 gap-3">
            {(['UP', 'DOWN'] as const).map((s) => (
              <button
                type="button"
                className={s}
                key={s}
                aria-pressed={side === s}
                onClick={() => choose(s)}
              >
                <Direction side={s} />
                <span className="num">{Number(eth(estimate(s), 2)).toFixed(2)}×</span>
              </button>
            ))}
          </div>
          <label className="pair" htmlFor="stake">
            {' '}
            {t('Сумма прогноза')}
            <span>{t('Мин. 0.001 ETH')}</span>
          </label>
          <div className="input flex items-center">
            <input
              id="stake"
              inputMode="decimal"
              autoComplete="off"
              maxLength={24}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
            ETH
          </div>
          <div className="amounts grid grid-cols-4 gap-2">
            {['0.01', '0.05', '0.1', '0.5'].map((a) => (
              <button type="button" key={a} aria-pressed={a === amount} onClick={() => setAmount(a)}>
                {a}
              </button>
            ))}
          </div>
          <div className="pair">
            <span>{t('Выплата при победе')}</span>
            <strong>≈ {eth(estimateWei, 5)} ETH</strong>
          </div>
          <button
            className={'primary ' + side}
            disabled={m.busy || !m.online || !left || !!(m.connected && (!value || insufficient))}
          >
            {m.busy
              ? t('Подтверждение…')
              : !m.connected
                ? t('Войти')
                : !value
                  ? t('Минимум 0.001 ETH')
                  : insufficient
                    ? t('Недостаточно средств')
                    : side === 'UP'
                      ? t('Прогноз на рост')
                      : t('Прогноз на падение')}
            {side === 'UP' ? <ArrowUpRight size={20} /> : <ArrowDownRight size={20} />}
          </button>
          <p className="hint">{t('Комиссия 3% учтена в расчёте')}</p>
        </form>
      )}
    </section>
  )
}
