'use client'
import { useEffect, useRef, useState } from 'react'
import { ArrowDownRight, ArrowUpRight, Pause, Play } from 'lucide-react'
import { useLanguage } from './locale'
import { eth } from './format'
import { attachFlow } from './flow-canvas'

interface PoolProps {
  up: bigint
  down: bigint
  market: string
  ready: boolean
}

export function PoolFlow({ up, down, ready, market }: PoolProps) {
  const { t } = useLanguage()
  const still = useRef<HTMLCanvasElement>(null)
  const overlay = useRef<HTMLCanvasElement>(null)
  const renderer = useRef<ReturnType<typeof attachFlow>>(undefined)
  const [paused, pause] = useState(false)
  const total = up + down
  const ratio = ready && total > 0n ? Number((1000n * up) / total) / 10 : null
  useEffect(() => {
    if (!still.current || !overlay.current) return
    const flow = attachFlow(still.current, overlay.current)
    renderer.current = flow
    return () => flow?.dispose()
  }, [])
  useEffect(() => {
    renderer.current?.update(ratio, paused, market)
  }, [ratio, paused, market])
  return (
    <div className="poolFlow" data-paused={paused}>
      <div className="ribbons">
        <canvas ref={still} aria-hidden="true" />
        <canvas ref={overlay} aria-hidden="true" />
        <div key={market} className="sides">
          <div>
            <span className="green inline">
              <ArrowUpRight size={17} />
              {t('Рост')}
            </span>
            <b>{ratio === null ? '···' : ratio.toFixed(1) + '%'}</b>
            <small>{ready ? eth(up) + ' ETH' : '···'}</small>
          </div>
          <div>
            <span className="red inline">
              {t('Падение')}
              <ArrowDownRight size={17} />
            </span>
            <b>{ratio === null ? '···' : (100 - ratio).toFixed(1) + '%'}</b>
            <small>{ready ? eth(down) + ' ETH' : '···'}</small>
          </div>
        </div>
      </div>
      <div className="between poolFoot">
        <div className="muted">
          {ready ? t('Общий пул') : t('Ожидаем открытия раунда')} {ready && <b>{eth(total)} ETH</b>}
        </div>
        {ratio !== null && (
          <button
            type="button"
            className="freeze"
            onClick={() => pause(!paused)}
            title={paused ? t('Запустить анимацию') : t('Остановить анимацию')}
          >
            {paused ? <Play size={15} /> : <Pause size={15} />}
          </button>
        )}
      </div>
    </div>
  )
}
