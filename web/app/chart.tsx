import { useLanguage } from './locale'
import { useEffect, useId, useRef, useState } from 'react'
import { type Tick } from '../../shared/market'
import { price, time } from './format'
import { Empty, percent } from './ui'

export interface Series {
  name: string
  color: string
  ticks: Tick[]
}
interface ChartProps {
  lines: Series[]
  compare?: boolean
  lock?: { price: number; at: number } | undefined
  candles?: boolean
  replay?: number
  height?: number
  label: string
}
export function Chart({
  lines,
  compare = false,
  lock,
  candles = false,
  replay,
  height = 280,
  label,
}: ChartProps) {
  const { t } = useLanguage()
  const ref = useRef<HTMLDivElement>(null)
  const id = useId().replaceAll(':', '')
  const [width, size] = useState(800)
  const [pointer, hover] = useState<number>()
  useEffect(() => {
    const observer = new ResizeObserver(([e]) => size(Math.floor(e.contentRect.width)))
    if (ref.current) observer.observe(ref.current)
    return () => observer.disconnect()
  }, [])
  const group = lines.filter((l) => l.ticks.length > 1)
  if (!group.length) return <Empty>{t('Недостаточно котировок для графика')}</Empty>
  const first = group[0].ticks
  const start = Math.min(...group.map((l) => l.ticks[0].timestamp))
  const end = Math.max(...group.map((l) => l.ticks.at(-1)!.timestamp))
  const format = compare ? percent : price
  const h = width < 520 ? Math.min(220, height) : height
  const w = Math.max(80, width - (compare ? 68 : 86))
  const sampled = group.map((line) => {
    const part = Math.max(1, Math.ceil(line.ticks.length / (w / (compare ? 4 : 1.8))))
    const display = line.ticks.filter((_, i) => i % part === 0 || i === line.ticks.length - 1)
    return { ...line, display, read: (p: number) => (compare ? (p / line.ticks[0].price - 1) * 100 : p) }
  })
  const values = sampled.flatMap((l) => l.ticks.map((t) => l.read(t.price)))
  if (lock) values.push(lock.price)
  const high = Math.max(...values),
    low = Math.min(...values)
  const pad = Math.max((high - low) * 0.1, 0.01)
  const y = (p: number) => 14 + ((high + pad - p) / (high - low + pad * 2)) * (h - 24)
  const x = (t: number) => ((t - start) / Math.max(1, end - start)) * (w - 6) + 3
  const n = Math.max(1, Math.min(6, Math.floor(w / 106)))
  const progress = replay === undefined ? undefined : first[replay]
  const focus = pointer === undefined ? progress : first[Math.round(pointer * (first.length - 1))]
  const focusX = focus ? x(focus.timestamp) : 0
  const stride = Math.max(1, Math.ceil(first.length / (w / 9)))
  const current = progress ?? first.at(-1)!
  const base = sampled[0].color
  const marks = [0, 1, 2, 3, 4]
  const guide = lock?.price ?? (compare ? 0 : current.price)
  return (
    <div className="plot" ref={ref}>
      <svg
        role="img"
        aria-label={label}
        tabIndex={0}
        width="100%"
        height={h + 34}
        onPointerLeave={() => hover(undefined)}
        onBlur={() => hover(undefined)}
        onPointerMove={(e) =>
          hover(
            Math.max(
              0,
              Math.min(1, (e.clientX - e.currentTarget.getBoundingClientRect().left - 3) / (w - 6)),
            ),
          )
        }
        onKeyDown={(e) => {
          if (e.key === 'Escape') hover(undefined)
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault()
            hover(
              Math.min(
                1,
                Math.max(0, (pointer ?? 1) + (e.key === 'ArrowLeft' ? -1 : 1) / (first.length - 1)),
              ),
            )
          }
        }}
      >
        <defs>
          <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
            <stop stopColor={base} stopOpacity=".18" />
            <stop offset="1" stopColor={base} stopOpacity=".005" />
          </linearGradient>
          <clipPath id={id + '-cut'}>
            <rect width={progress ? x(progress.timestamp) + 1 : w} height={h} />
          </clipPath>
        </defs>
        {marks.map((i) => {
          const v = low + ((high - low) * i) / 4,
            yy = high === low ? h / 2 : y(v)
          if (high === low && i !== 2) return null
          return (
            <g key={i}>
              <path d={`M0 ${yy}H${w}`} className="rule" strokeDasharray="3 4" />
              {(compare || Math.abs(yy - y(current.price)) > 22) && (
                <text y={yy + 4} x={width - 2} textAnchor="end">
                  {format(v)}
                </text>
              )}
            </g>
          )
        })}
        {Array.from({ length: n + 1 }, (_, i) => {
          const t = start + (i * (end - start)) / n
          return (
            <text key={i} x={x(t)} y={h + 24} textAnchor={!i ? 'start' : 'middle'}>
              {time(t, end - start < 600000)}
            </text>
          )
        })}
        {compare && <path d={`M0 ${y(0)}H${w}`} stroke="#62666a" />}
        {lock && (
          <g>
            {lock.at >= start && lock.at <= end && (
              <>
                <rect
                  x={x(lock.at)}
                  y="4"
                  width={w - x(lock.at)}
                  height={h - 4}
                  fill="var(--accent)"
                  opacity=".045"
                />
                <path d={`M${x(lock.at)} 4V${h}`} stroke="var(--accent)" strokeDasharray="4 4" />
              </>
            )}
            <path d={`M0 ${y(guide)}H${w}`} stroke="#92979c" strokeDasharray="5 4" />
          </g>
        )}
        {candles
          ? first.map((t, i) => {
              if (i % stride) return null
              const group = first.slice(i, i + stride).map((a) => a.price)
              const close = group.at(-1) ?? t.price
              const color = close >= t.price ? 'var(--up)' : 'var(--down)'
              return (
                <g key={i}>
                  <line
                    x1={x(t.timestamp)}
                    x2={x(t.timestamp)}
                    y1={y(Math.max(...group))}
                    y2={y(Math.min(...group))}
                    stroke={color}
                  />
                  <rect
                    x={x(t.timestamp) - 2.5}
                    y={Math.min(y(t.price), y(close))}
                    height={Math.max(1, Math.abs(y(t.price) - y(close)))}
                    width="5"
                    fill={color}
                  />
                </g>
              )
            })
          : sampled.map(({ color, display, read, name }) => {
              const coords = display
                .map((t) => x(t.timestamp).toFixed(2) + ',' + y(read(t.price)).toFixed(2))
                .join(' ')
              const last = progress ?? display.at(-1)!
              return (
                <g key={name}>
                  {progress && (
                    <polyline
                      points={coords}
                      fill="none"
                      stroke="#5a6066"
                      strokeWidth="1.5"
                      strokeDasharray="4 4"
                    />
                  )}
                  <g clipPath={'url(#' + id + '-cut)'}>
                    {(!compare || group.length === 1) && (
                      <polygon
                        points={'3,' + h + ' ' + coords + ' ' + (w - 3) + ',' + h}
                        fill={'url(#' + id + ')'}
                      />
                    )}
                    <polyline
                      points={coords}
                      fill="none"
                      stroke={color}
                      strokeWidth={compare ? 2 : 2.2}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
                  </g>
                  <circle
                    cx={x(last.timestamp)}
                    cy={y(read(last.price))}
                    r="7"
                    opacity=".18"
                    fill={color}
                  />
                  <circle cx={x(last.timestamp)} cy={y(read(last.price))} r="3.5" fill={color} />
                </g>
              )
            })}
        {!compare && (
          <g transform={`translate(0 ${y(current.price)})`}>
            <path d={'M0 0H' + w} stroke={base} opacity=".58" strokeDasharray="3 4" />
            <rect x={w + 2} width="84" y="-12" height="24" rx="4" fill={base} />
            <text className="badgeText" x={w + 44} y="4" textAnchor="middle">
              {price(current.price)}
            </text>
          </g>
        )}
        {focus && (
          <g>
            <path d={`M${focusX} 4V${h}`} stroke="#b0b6be" strokeDasharray="4 3" />
            {sampled.map((line) => {
              const t = line.ticks.find((v) => v.timestamp >= focus.timestamp) ?? line.ticks.at(-1)!
              return (
                <circle
                  key={line.name}
                  cx={focusX}
                  cy={y(line.read(t.price))}
                  r="4.5"
                  stroke="var(--bg)"
                  strokeWidth="2"
                  fill={line.color}
                />
              )
            })}
            {!compare && pointer !== undefined && (
              <path d={`M0 ${y(focus.price)}H${w}`} stroke="#858b94" strokeDasharray="3 5" />
            )}
          </g>
        )}
      </svg>
      {focus && pointer !== undefined && (
        <div
          className="tip"
          style={{
            left: Math.max(0, Math.min(width - 156, focusX > w * 0.55 ? focusX - 166 : focusX + 12)),
          }}
        >
          <span>{time(focus.timestamp)}</span>
          {sampled.map((line) => {
            const t = line.ticks.find((v) => v.timestamp >= focus.timestamp) ?? line.ticks.at(-1)!
            return (
              <div key={line.name}>
                <b style={{ color: line.color }}>{line.name}</b>
                {format(line.read(t.price))}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
