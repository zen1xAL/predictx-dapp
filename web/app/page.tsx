'use client'
import { useState } from 'react'
import Link from 'next/link'
import { ArrowUpRight, Play, ArrowRight } from 'lucide-react'
import { useSession } from './shell'
import { useLanguage } from './locale'
import { split, type Pair } from '../../shared/market'
import { code, Spark, delta, detailPath, percent, Quote, tradePath } from './ui'
import { PoolFlow } from './pool-flow'
import { remaining } from './format'

export default function Landing() {
  const { list, data, demo, now, markets, online } = useSession()
  const { t } = useLanguage()
  const [selected, select] = useState<Pair>('ETHUSDT')
  const market = markets[selected]
  const round = online && market?.active && market.active.lock > now ? market.active : undefined
  const pool = round && split(round)
  const last = market?.history[0]
  const steps = [
    [
      t('Выберите рынок'),
      t(
        'Откройте график и укажите направление движения цены. До фиксации можно сделать один прогноз на раунд.',
      ),
    ],
    [
      t('Сравните цены'),
      t(
        'Цена в начале раунда станет точкой отсчёта. Исход определит цена закрытия. Если цены совпадут, залог вернётся.',
      ),
    ],
    [
      t('Проверьте расчёт'),
      t(
        'Победители делят 97% пула пропорционально вкладам. Откройте повтор, чтобы проверить обе цены и размер выплаты.',
      ),
    ],
  ]
  return (
    <>
      <section className="intro">
        <div className="lead">
          <p className="kicker">{t('Рынки прогнозов')}</p>
          <h1>{t('Куда пойдёт цена?')}</h1>
          <p>
            {data && !demo
              ? t('Прогнозируйте движение ETH в тестовой сети Sepolia.')
              : t('Выберите рост или падение на учебном счёте. Через минуту проверьте результат.')}
          </p>
          <div className="leadActions">
            <Link className="launch" href="/markets">
              {t('Открыть рынки')} <ArrowUpRight size={20} />
            </Link>
            <Link href={last ? detailPath(last) : '/rounds'} className="preview">
              <Play size={16} />
              {t('Смотреть повтор')}
            </Link>
          </div>
        </div>
        <div className="showcase">
          <div className="between flowHead">
            <Link href={tradePath(selected)}>
              <span key={selected}>{code(selected)}/USDT</span> <ArrowUpRight size={15} />{' '}
              {round && <small>#{round.id}</small>}
            </Link>
            {round && (
              <span className="muted">
                {t('До фиксации')} <b>{remaining(round.lock - now)}</b>
              </span>
            )}
          </div>
          <PoolFlow market={selected} up={pool?.up ?? 0n} down={pool?.down ?? 0n} ready={!!round} />
        </div>
      </section>
      <div className="ticker" role="group" aria-label={t('Рынок для распределения')}>
        {list.map((m) => {
          const ticks = m.ticks.slice(-300)
          const change = delta(ticks)
          const fresh = online && now - (ticks.at(-1)?.timestamp ?? 0) < 8000
          return (
            <button
              key={m.symbol}
              type="button"
              aria-pressed={selected === m.symbol}
              onClick={() => select(m.symbol)}
            >
              <span>
                {code(m.symbol)}/USDT <strong>{fresh ? <Quote ticks={ticks} /> : '···'}</strong>
              </span>
              {fresh ? <Spark ticks={ticks} /> : <span />}
              <span className={fresh && change < 0 ? 'red' : 'green'}>
                {fresh ? percent(change) : '···'} <small>{t('за 5 мин')}</small>
              </span>
            </button>
          )
        })}
      </div>
      <section className="how">
        <h2>{t('Как устроен раунд')}</h2>
        <div>
          {steps.map(([name, text], i) => (
            <article key={i}>
              <span>0{i + 1}</span>
              <h3>{name}</h3>
              <p>{text}</p>
            </article>
          ))}
        </div>
        <Link href="/markets" className="accentLink">
          {t('Выбрать рынок')}
          <ArrowRight size={18} />
        </Link>
      </section>
    </>
  )
}
