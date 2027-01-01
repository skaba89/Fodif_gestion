import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PostgresThrottlerStorageService } from '../common/postgres-throttler-storage.service';
import { MetricsModule } from '../metrics/metrics.module';
import { AI_PROVIDER, AiProvider, disabledAiProvider } from './ai-provider';
import { AiGatewayService, positiveInteger } from './ai-gateway.service';
import { DsigAiProvider } from './dsig-ai.provider';

/** An unknown or incomplete configuration stops the start-up instead of silently changing engine. */
export function createAiProvider(config: ConfigService): AiProvider {
  const selected = (config.get<string>('AI_PROVIDER') ?? '').trim().toLowerCase() || 'disabled';
  if (selected === 'disabled') return disabledAiProvider;
  if (selected !== 'dsig') throw new Error(`Unsupported AI_PROVIDER: ${selected}`);
  const baseUrl = config.get<string>('AI_GATEWAY_URL')?.trim();
  const apiKey = config.get<string>('AI_GATEWAY_KEY')?.trim();
  if (!baseUrl || !apiKey) throw new Error('AI_GATEWAY_URL and AI_GATEWAY_KEY are required when AI_PROVIDER=dsig');
  const timeoutMs = positiveInteger(config.get<string>('AI_GATEWAY_TIMEOUT_MS'), 60_000, 'AI_GATEWAY_TIMEOUT_MS');
  return new DsigAiProvider({ baseUrl, apiKey, timeoutMs });
}

@Module({
  imports: [MetricsModule],
  providers: [
    PostgresThrottlerStorageService,
    AiGatewayService,
    { provide: AI_PROVIDER, inject: [ConfigService], useFactory: createAiProvider },
  ],
  exports: [AiGatewayService],
})
export class AiGatewayModule {}
