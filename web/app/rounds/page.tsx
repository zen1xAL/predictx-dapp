'use client'
import { useLanguage } from '../locale'
import { Suspense, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { ChevronRight, Play, Search } from 'lucide-react'
import { split, winner } from '../../../shared/market'
import { useSession } from '../shell'
import { code, Coin, Direction, Empty, detailPath } from '../ui'
import { eth, price, time } from '../format'

function Archive() {
  const { t } = useLanguage()
  const { list } = useSession()
  const search = useSearchParams()
  const market = search.get('market') ?? ''
  const side = search.get('side') ?? ''
  const [query, filter] = useState('')
  const [limit, more] = useState(12)
  const rows = list
    .filter((l) => !market || l.symbol === market)
    .flatMap((l) => l.history)
    .filter(
      (r) =>
        (!side || side === (winner(r) ?? 'CANCELLED')) &&
        String(r.id).includes(query.trim().replace('#', '')),
    )
    .sort((a, b) => b.close - a.close)
  return (
    <>
      <div className="pageTitle">
        <h1>{t('Архив раундов')}</h1>
        <label className="search">
          <Search size={17} />
          <input
            type="search"
            aria-label={t('Поиск по номеру')}
            placeholder={t('Номер раунда')}
            value={query}
            onChange={(e) => filter(e.target.value)}
          />
        </label>
      </div>
      <div className="filters between">
        <div className="seg">
          {['', ...list.map((l) => l.symbol)].map((s) => (
            <Link
              key={s}
              aria-current={market === s ? 'page' : undefined}
              href={'/rounds?market=' + s + '&side=' + side}
            >
              {s.slice(0, 3) || t('Все рынки')}
            </Link>
          ))}
        </div>
        <div className="seg">
          {[
            ['', t('Все исходы')],
            ['UP', t('Рост')],
            ['DOWN', t('Падение')],
            ['CANCELLED', t('Возврат')],
          ].map(([val, label]) => (
            <Link
              key={val}
              aria-current={side === val ? 'page' : undefined}
              href={'/rounds?market=' + market + '&side=' + val}
            >
              {label}
            </Link>
          ))}
        </div>
      </div>
      <div className="surface historyList">
        <div className="archiveRow captions">
          <span>{t('Рынок / раунд')}</span>
          <span>{t('Закрытие')}</span>
          <span>{t('Фиксация')}</span>
          <span>{t('Финал')}</span>
          <span>{t('Пул, ETH')}</span>
          <span>{t('Исход')}</span>
          <span>{t('Разбор')}</span>
        </div>
        {rows.slice(0, limit).map((r) => (
          <Link className="archiveRow" href={detailPath(r)} key={r.symbol + r.id}>
            <span className="inline">
              <Coin s={r.symbol} size={25} />
              <b>{code(r.symbol)}</b> #{r.id}
            </span>
            <span>{time(r.close)}</span>
            <span>{r.lockPrice ? price(r.lockPrice) : '···'}</span>
            <span>{r.closePrice ? price(r.closePrice) : '···'}</span>
            <span>{eth(split(r).pool)}</span>
            <Direction side={winner(r)} />
            <span className="inline">
              <Play size={14} /> {t('Повтор')}{' '}
            </span>
          </Link>
        ))}
        {!rows.length && <Empty>{t('По этим условиям нет завершённых раундов.')}</Empty>}
      </div>
      {limit < rows.length && (
        <button className="more inline" onClick={() => more(limit + 12)}>
          {' '}
          {t('Показать ещё')} <ChevronRight size={16} />
        </button>
      )}
    </>
  )
}
export default function Rounds() {
  const { t } = useLanguage()
  return (
    <Suspense fallback={<Empty>{t('Открываем архив')}</Empty>}>
      <Archive />
    </Suspense>
  )
}
