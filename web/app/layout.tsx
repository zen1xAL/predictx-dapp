import '@fontsource-variable/ibm-plex-sans/wght.css'
import '@fontsource-variable/manrope/wght.css'
import './style.css'
import { Language } from './locale'
import { Shell } from './shell'
import { Providers } from './providers'

export const metadata = {
  title: 'PredictX | Рынки прогнозов',
  description: 'Учебный терминал бинарных прогнозов',
}
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru">
      <body>
        <Language>
          <Providers>
            <Shell>{children}</Shell>
          </Providers>
        </Language>
      </body>
    </html>
  )
}
