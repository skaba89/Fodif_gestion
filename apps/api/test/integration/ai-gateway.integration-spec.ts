/** The daily quota of AI calls, shared by all instances, against real PostgreSQL. No gateway is called. */
import { ConfigService } from '@nestjs/config';
import { AiProvider, StructuredAiRequest } from '../../src/ai-gateway/ai-provider';
import { AiGatewayService } from '../../src/ai-gateway/ai-gateway.service';
import { PostgresThrottlerStorageService } from '../../src/common/postgres-throttler-storage.service';
import { MetricsService } from '../../src/metrics/metrics.service';
import { IntegrationDatabase, startIntegrationDatabase } from './support/database';

const REQUEST: StructuredAiRequest = { schemaId: 'fodip.test.v1', schemaVersion: 1, jsonSchema: {}, instructions: 'x', content: 'x' };

describe('AI gateway daily quota (real PostgreSQL)', () => {
  let integrationDb: IntegrationDatabase;
  const structured = jest.fn();
  const instance = () => new AiGatewayService({ structured } as AiProvider, new PostgresThrottlerStorageService(integrationDb.db),
    new MetricsService(), { get: (key: string) => (key === 'AI_GATEWAY_DAILY_LIMIT' ? '2' : undefined) } as unknown as ConfigService);
  const outcome = async (ai: AiGatewayService) => {
    const result = await ai.suggest('test', REQUEST, (data) => data);
    return result.status === 'MANUAL' ? result.reason : result.status;
  };

  beforeAll(async () => { integrationDb = await startIntegrationDatabase(); }, 180_000);
  afterAll(async () => { await integrationDb.stop(); });
  beforeEach(async () => {
    await integrationDb.reset();
    structured.mockReset().mockResolvedValue({ ok: true, data: {}, model: 'synthetique' });
  });

  it('stays closed after the first refusal, on every instance, then reopens after 24 hours', async () => {
    const [first, second] = [instance(), instance()];
    const outcomes = [];
    for (const ai of [first, second, first, second, first, second]) {
      outcomes.push(await outcome(ai));
      // A later call must fall in a later millisecond, as in real life.
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    expect(outcomes).toEqual(['SUGGESTION', 'SUGGESTION', ...Array(4).fill('QUOTA_EXCEEDED')]);
    expect(structured).toHaveBeenCalledTimes(2);

    await integrationDb.pool.query(`UPDATE rate_limit_blocks SET block_expires_at = block_expires_at - INTERVAL '24 hours'`);
    await expect(outcome(first)).resolves.toBe('SUGGESTION');
  });

  it('calls nothing when the quota cannot be counted', async () => {
    const broken = { transaction: () => Promise.reject(new Error('down')) } as unknown as ConstructorParameters<typeof PostgresThrottlerStorageService>[0];
    const ai = new AiGatewayService({ structured } as AiProvider, new PostgresThrottlerStorageService(broken), new MetricsService(), { get: () => undefined } as unknown as ConfigService);
    await expect(outcome(ai)).resolves.toBe('UNAVAILABLE');
    expect(structured).not.toHaveBeenCalled();
  });
});
