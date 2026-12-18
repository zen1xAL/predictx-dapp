import 'reflect-metadata'
import { Module } from '@nestjs/common'
import { APP_GUARD, NestFactory } from '@nestjs/core'
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler'
import { Api, Market, Feed } from './market'
import { Auth, origin } from './auth'

@Module({
  imports: [ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }])],
  controllers: [Api],
  providers: [Auth, Market, Feed, { provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}

export async function bootstrap(port = Number(process.env.PORT ?? 4000)) {
  const app = await NestFactory.create(AppModule, { logger: ['warn', 'error'] })
  app.enableCors({ origin: origin.origin })
  app.enableShutdownHooks()
  await app.listen(port, '127.0.0.1')
  return app
}
if (require.main === module) bootstrap().then(() => console.log('PredictX API ready'))
