'use client'
import { useLanguage } from '../../../locale'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, ArrowUpRight, Pause, Play, RotateCcw } from 'lucide-react'
import { payout, split, winner, type Round, type Tick } from '../../../../../shared/market'
import { api } from '../../../use-market'
import { useSession } from '../../../shell'
import { eth, price, time } from '../../../format'
import { code, Coin, Direction, Empty, tradePath } from '../../../ui'
import { Chart } from '../../../chart'

interface Recording {
  round: Round
  ticks: Tick[]
}
function Player({ ticks, round: r }: Recording) {
  const { t } = useLanguage()
  const last = ticks.length - 1
  const [at, seek] = useState(last)
  const [playing, play] = useState(false)
  const [speed, setSpeed] = useState(4)
  useEffect(() => {
    if (!playing || at >= last) return
    const timer = setTimeout(
      () => {
        seek(at + 1)
        if (at + 1 === last) play(false)
      },
      Math.max(24, (ticks[at + 1].timestamp - ticks[at].timestamp) / speed),
    )
    return () => clearTimeout(timer)
  }, [at, last, playing, speed, ticks])
  if (!ticks.length) return <Empty>{t('Нет сохранённых котировок.')}</Empty>
  const current = ticks[at]
  const diff = r.lockPrice ? current.price - r.lockPrice : null
  const complete =
    ticks.length > 2 && ticks.slice(1).every((t, i) => t.timestamp - ticks[i].timestamp < 6000)
  return (
    <section className="surface graph replay">
      <div className="between">
        <div>
          <small>
            {t('Цена в')} {time(current.timestamp)}
          </small>
          <strong>
            {price(current.price)} <small>USDT</small>
          </strong>
        </div>
        {diff !== null && (
          <b className={diff < 0 ? 'red' : 'green'}>
            {diff > 0 ? '+' : ''}
            {price(diff)} USDT
          </b>
        )}
      </div>
      {complete ? (
        <>
          <Chart
            lines={[{ ticks, name: code(r.symbol), color: 'var(--accent)' }]}
            label={t('Повтор движения цены')}
            replay={at}
            height={292}
            lock={r.lockPrice ? { price: r.lockPrice, at: r.lock } : undefined}
          />
          <div className="controls">
            <button
              aria-label={playing ? t('Пауза') : t('Воспроизвести')}
              className="play"
              onClick={() => {
                if (at === last) seek(0)
                play(!playing)
              }}
            >
              {playing ? <Pause /> : <Play />}
            </button>
            <button
              title={t('В начало')}
              onClick={() => {
                play(false)
                seek(0)
              }}
            >
              <RotateCcw size={18} />
            </button>
            <input
              type="range"
              aria-label={t('Момент раунда')}
              min="0"
              max={last}
              value={at}
              onChange={(e) => {
                play(false)
                seek(Number(e.target.value))
              }}
            />
            <select
              aria-label={t('Скорость повтора')}
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
            >
              {[1, 2, 4, 8].map((n) => (
                <option key={n} value={n}>
                  {n}×
                </option>
              ))}
            </select>
          </div>
        </>
      ) : (
        <Empty>{t('Для непрерывного повтора недостаточно сохранённых цен.')}</Empty>
      )}
      <div className="between endpoints">
        <div>
          <small>
            {t('Фиксация ·')} {time(r.lock)}
          </small>
          {r.lockPrice ? price(r.lockPrice) : '···'}
        </div>
        <div>
          <small>
            {t('Закрытие ·')} {time(r.close)}
          </small>
          {r.closePrice ? price(r.closePrice) : '···'}
        </div>
      </div>
    </section>
  )
}
function Settlement({ r }: { r: Round }) {
  const { t } = useLanguage()
  const { pool, up, down, fee, ratio } = split(r)
  const side = winner(r)
  const { positions } = useSession()
  const p = positions.find((p) => p.round.id === r.id && p.round.symbol === r.symbol)
  const winners = side === 'UP' ? up : down
  return (
    <section className="surface calculation">
      <div className="between">
        <h2>{t('Расчёт раунда')}</h2>
        <Direction side={side} />
      </div>
      <div className="ratio">
        <div style={{ width: ratio + '%' }} />
        <div style={{ width: 100 - ratio + '%' }} />
      </div>
      <div className="between">
        <span className="green">
          {t('Рост')} {eth(up)}
        </span>
        <span className="red">
          {t('Падение')} {eth(down)}
        </span>
      </div>
      <dl>
        <dt>{t('Общий пул')}</dt>
        <dd>{eth(pool)} ETH</dd>
        <dt>
          {t('Комиссия')} {side ? '3%' : ''}
        </dt>
        <dd>{eth(fee, 6)} ETH</dd>
        <dt>{t('К распределению')}</dt>
        <dd>{eth(pool - fee, 6)} ETH</dd>
        {side && (
          <>
            <dt>{t('Вклад победителей')}</dt>
            <dd>{eth(winners)} ETH</dd>
          </>
        )}
      </dl>
      {side ? (
        <div className="formula">
          <small>{t('Выплата на 1 ETH победителя')}</small>
          <p>
            {eth(pool - fee, 6)} / {eth(winners)}
          </p>
          <strong>≈ {eth(((pool - fee) * 10n ** 18n) / winners, 5)} ETH</strong>
        </div>
      ) : (
        <p>{t('При отмене всем участникам возвращается полный залог.')}</p>
      )}
      {p && (
        <Link href="/portfolio" className="accentLink">
          {' '}
          {t('Моя выплата')} {eth(payout(p) ?? 0n, 6)} ETH <ArrowUpRight size={16} />
        </Link>
      )}
    </section>
  )
}
export default function Replay() {
  const { t } = useLanguage()
  const { symbol, id } = useParams<{ symbol: string; id: string }>()
  const { data, isPending } = useQuery({
    queryKey: ['replay', symbol, id],
    retry: false,
    queryFn: async (): Promise<Recording> => {
      const result = await fetch(
        api + '/api/v1/rounds/' + encodeURIComponent(symbol) + '/' + encodeURIComponent(id),
      )
      if (!result.ok) throw Error('Unavailable')
      return result.json()
    },
  })
  if (isPending) return <Empty>{t('Загружаем котировки…')}</Empty>
  if (!data)
    return (
      <Empty>
        {' '}
        {t('Раунд недоступен.')} <Link href="/rounds">{t('Открыть архив')}</Link>
      </Empty>
    )
  const r = data.round
  return (
    <>
      <Link href={'/rounds?market=' + r.symbol} className="inline back">
        <ArrowLeft size={16} /> {t('Архив')} {code(r.symbol)}
      </Link>
      <div className="pageTitle">
        <h1 className="inline">
          <Coin s={r.symbol} />
          {code(r.symbol)} {t('· Раунд #')}
          {r.id}
        </h1>
        <Link className="accentLink" href={tradePath(r.symbol)}>
          {' '}
          {t('В терминал')} <ArrowUpRight size={16} />
        </Link>
      </div>
      <div className="terminal">
        <Player {...data} />
        <Settlement r={r} />
      </div>
    </>
  )
}
