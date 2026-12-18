// Logical coordinates keep both layers aligned at every screen density.
const steps = 128
const span = 1360
const height = 760
const dx = span / steps
type Band = { color: string; share: number; y: (i: number, k: number) => number }

function ribbon(direction: 1 | -1, share: number, neutral: boolean): Band {
  const color = neutral ? '100,100,108' : direction === 1 ? '255,96,67' : '43,212,164'
  const width = share * 144
  const path = Array.from({ length: steps + 1 }, (_, i) => {
    const v = (2 * i) / steps - 1
    const angle = 2.65 * v + direction * 0.76
    return {
      center: height / 2 + direction * (246 * Math.sin(v * 1.88) + 17 * Math.sin(v * 5.8)),
      thickness: width * (0.68 + 0.26 * Math.sin(2.65 * v + 0.7) + 0.23 * v * v),
      twist: Math.sin(angle) * width * 0.38,
    }
  })
  return {
    color,
    share,
    y(i, k) {
      const p = path[i]
      return p.center + direction * (p.thickness * k + p.twist * (1 - k * k))
    },
  }
}

// Glass edges and reflections change only when the pool split or size changes.
function paintGlass(ctx: CanvasRenderingContext2D, band: Band) {
  const { color, y } = band
  const fade = (rgb: string, peak?: number) => {
    const gradient = ctx.createLinearGradient(0, 0, span, 0)
    for (let i = 0; i <= 24; i++) {
      const x = i / 24
      const reflection = peak === undefined ? 1 : 0.05 + 0.95 * Math.exp(-(((x - peak) / 0.103) ** 2))
      gradient.addColorStop(x, 'rgba(' + rgb + ',' + Math.sin(Math.PI * x) ** 1.5 * reflection + ')')
    }
    return gradient
  }
  const tint = fade(color)
  function stroke(k: number, size: number, gradient: CanvasGradient, alpha: number) {
    ctx.globalAlpha = alpha
    ctx.strokeStyle = gradient
    ctx.lineWidth = size
    ctx.beginPath()
    for (let i = 0; i <= steps; i++) ctx.lineTo(i * dx, y(i, k))
    ctx.stroke()
  }
  const layers = Math.ceil(150 * band.share) + 12
  for (let j = 0; j <= layers; j++) {
    const k = (j / layers) * 2 - 1
    stroke(k, 3.1, tint, 0.046 + 0.16 * Math.abs(k) ** 6 + 0.068 * Math.exp(-(((k - 0.45) / 0.14) ** 2)))
  }
  for (const k of [-1, 1, -0.88, 0.83, 0.54, -0.34]) {
    const light = fade('224,244,255', 0.5 + k * 0.24)
    stroke(k, 1.85, tint, 0.66)
    stroke(k, 1.3, light, 0.94)
    stroke(k, 5, light, 0.18)
  }
  for (let j = 0; j < 32; j++)
    stroke(j / 15.5 - 1, 1.3, fade('240,248,255', 0.42 + (j / 31 - 0.5) * 0.45), 0.1)
}

function glints(ctx: CanvasRenderingContext2D, band: Band, time: number) {
  for (let j = 0; j < 3; j++) {
    const phase = (time * 0.097 + j / 3) % 1
    const shine = ctx.createLinearGradient(0, 0, span, 0)
    shine.addColorStop(Math.max(0, phase - 0.18), 'transparent')
    shine.addColorStop(phase, 'rgba(242,249,255,' + Math.sin(Math.PI * phase) ** 2 + ')')
    shine.addColorStop(Math.min(1, phase + 0.045), 'transparent')
    ctx.strokeStyle = shine
    const from = Math.max(0, Math.floor((phase - 0.2) * steps))
    const to = Math.min(steps, Math.ceil((phase + 0.06) * steps))
    ctx.beginPath()
    for (let i = from; i <= to; i++) ctx.lineTo(i * dx, band.y(i, j === 0 ? 1 : j === 1 ? -0.88 : 0.54))
    for (const w of [2, 6, 15]) {
      ctx.globalAlpha = w === 2 ? 0.94 : w === 6 ? 0.21 : 0.05
      ctx.lineWidth = w
      ctx.stroke()
    }
  }
  ctx.fillStyle = 'rgb(' + band.color + ')'
  for (let j = 0; j < 500 * band.share; j++) {
    const a = (j * 0.618033989 + time * (0.045 + (0.04 * (j % 13)) / 13)) % 1
    const x = steps * a,
      i = Math.floor(x),
      k = Math.sin(j * 319.9) * 1.27
    const y = band.y(i, k) + (x - i) * (band.y(i + 1, k) - band.y(i, k))
    ctx.globalAlpha = (0.56 + 0.42 * Math.cos(j * 74 + time)) * Math.sin(Math.PI * a) ** 2
    const size = j % 8 ? 1.7 : 3.1
    ctx.fillRect(a * span, y + Math.sin(2.1 * j) * 13, size, size)
  }
}

export function attachFlow(base: HTMLCanvasElement, lights: HTMLCanvasElement) {
  const still = base.getContext('2d'),
    overlay = lights.getContext('2d')
  if (!still || !overlay) return
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let visible = false,
    paused = false,
    dirty = true
  let ratio: number | null = null
  let last = 0,
    frame = 0,
    time = 0
  let bands: Band[] = []
  let pointerX = 0,
    pointerY = 0,
    tiltX = 0,
    tiltY = 0
  const area = base.parentElement
  const follow = (event: PointerEvent) => {
    if (
      !area ||
      event.pointerType === 'touch' ||
      paused ||
      reduced.matches ||
      !visible ||
      ratio === null
    )
      return
    const bounds = area.getBoundingClientRect()
    pointerX = (event.clientX - bounds.left) / bounds.width - 0.5
    pointerY = (event.clientY - bounds.top) / bounds.height - 0.5
  }
  const recenter = () => {
    pointerX = pointerY = 0
  }
  area?.addEventListener('pointermove', follow)
  area?.addEventListener('pointerleave', recenter)
  area?.addEventListener('pointercancel', recenter)
  let market: string | undefined
  let blend: Animation | undefined
  let reveal: Animation | undefined
  const stopBlend = () => {
    blend?.cancel()
    reveal?.cancel()
    blend = reveal = undefined
  }
  const animate = (now: number) => {
    if (now - last >= 1000 / 24 - 1) {
      time += Math.min(75, now - last) / 1000
      last = now
      overlay.clearRect(0, 0, span, height)
      // Move the reflection in the existing frame loop, leaving the data geometry intact.
      tiltX += (pointerX - tiltX) * 0.22
      tiltY += (pointerY - tiltY) * 0.22
      overlay.save()
      overlay.translate(tiltX * 24, tiltY * 18)
      for (const band of bands) glints(overlay, band, time + tiltX * 0.92)
      overlay.restore()
    }
    frame = requestAnimationFrame(animate)
  }
  const refresh = (swap = false) => {
    cancelAnimationFrame(frame)
    if (blend) {
      stopBlend()
      overlay.clearRect(0, 0, span, height)
    }
    if (!visible || document.hidden || reduced.matches || paused || swap) {
      recenter()
      tiltX = tiltY = 0
    }
    if (!visible || document.hidden) return
    if (dirty) {
      const width = Math.min(1440, Math.ceil(base.clientWidth * Math.min(2, devicePixelRatio * 1.45)))
      if (!width) return
      // Reuse the highlights layer for the previous market during the crossfade.
      const crossfade = swap && !paused && !reduced.matches && bands.length > 0 && base.width === width
      for (const ctx of [overlay, still]) {
        const canvas = ctx.canvas
        if (canvas.width !== width || canvas.height !== Math.round((width * height) / span)) {
          canvas.width = width
          canvas.height = Math.round((width * height) / span)
        }
        ctx.setTransform(width / span, 0, 0, canvas.height / height, 0, 0)
        ctx.globalCompositeOperation = 'lighter'
        ctx.clearRect(0, 0, span, height)
        if (crossfade && ctx === overlay) ctx.drawImage(base, 0, 0, span, height)
      }
      const up = (ratio ?? 50) / 100
      bands = []
      if (up < 1) bands.push(ribbon(1, 1 - up, ratio === null))
      if (up > 0) bands.push(ribbon(-1, up, ratio === null))
      for (const band of bands) paintGlass(still, band)
      dirty = false
      if (crossfade) {
        const options = { duration: 310, easing: 'cubic-bezier(.2,.7,.25,1)', fill: 'forwards' as const }
        reveal = base.animate(
          [
            { opacity: 0, transform: 'scale(.96)' },
            { opacity: 1, transform: 'scale(1)' },
          ],
          options,
        )
        const fade = lights.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(1.04)' }], options)
        blend = fade
        fade.onfinish = () => {
          if (blend === fade) refresh()
        }
        return
      }
    }
    if (!paused && !reduced.matches && ratio !== null) {
      last = performance.now()
      frame = requestAnimationFrame(animate)
    }
  }
  const resize = new ResizeObserver(() => {
    dirty = true
    refresh()
  })
  const view = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    refresh()
  })
  resize.observe(base)
  view.observe(base)
  const resume = () => refresh()
  reduced.addEventListener('change', resume)
  document.addEventListener('visibilitychange', resume)
  return {
    update(value: number | null, stop: boolean, selected: string) {
      const swap = market !== undefined && selected !== market
      market = selected
      dirty ||= swap || value !== ratio
      ratio = value
      paused = stop
      refresh(swap)
    },
    dispose() {
      stopBlend()
      cancelAnimationFrame(frame)
      area?.removeEventListener('pointermove', follow)
      area?.removeEventListener('pointerleave', recenter)
      area?.removeEventListener('pointercancel', recenter)
      view.disconnect()
      resize.disconnect()
      reduced.removeEventListener('change', resume)
      document.removeEventListener('visibilitychange', resume)
    },
  }
}
