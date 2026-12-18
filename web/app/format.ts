import { formatEther } from 'viem'
const priceFormat = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})
export const price = (v: number) => priceFormat.format(v)
export const eth = (v: bigint | string, digits = 4) =>
  Number(Number(typeof v === 'string' ? v : formatEther(v)).toFixed(digits)).toString()
export const time = (n: number, sec = true) =>
  new Date(n).toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
    ...(sec ? { second: '2-digit' } : {}),
  })
export function remaining(ms: number) {
  const n = Math.ceil(Math.max(ms, 0) / 1000)
  return [Math.floor(n / 60), n % 60].map((i) => String(i).padStart(2, '0')).join(':')
}
