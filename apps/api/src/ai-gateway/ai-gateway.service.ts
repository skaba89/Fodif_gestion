import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { Counter } from 'prom-client';
import { PostgresThrottlerStorageService } from '../common/postgres-throttler-storage.service';
import { MetricsService } from '../metrics/metrics.service';
import { AI_PROVIDER, AiFailure, AiProvider, disabledAiProvider, StructuredAiRequest } from './ai-provider';

const DAY_MS = 86_400_000;

export function positiveInteger(raw: string | undefined, fallback: number, name: string): number {
  const value = raw?.trim() ? Number(raw) : fallback;
  if (!Number.isSafeInteger(value) || value < 1) throw new Error(`${name} must be a positive integer`);
  return value;
}

function safeParse<T>(parse: (data: Record<string, unknown>) => T | null, data: Record<string, unknown>): T | null {
  try {
    return parse(data) ?? null;
  } catch {
    return null;
  }
}

/** A suggestion is never a decision: every result, available or not, sends the file to a person. */
export type AiSuggestion<T> =
  | { status: 'SUGGESTION'; value: T; model: string; correlationId: string; humanReviewRequired: true }
  | { status: 'MANUAL'; reason: AiFailure; correlationId: string; humanReviewRequired: true };

@Injectable()
export class AiGatewayService {
  private readonly logger = new Logger(AiGatewayService.name);
  private readonly calls: Counter<'purpose' | 'outcome'>;
  private readonly dailyLimit: number;

  constructor(
    @Inject(AI_PROVIDER) private readonly provider: AiProvider,
    private readonly quotas: PostgresThrottlerStorageService,
    metrics: MetricsService,
    config: ConfigService,
  ) {
    this.dailyLimit = positiveInteger(config.get<string>('AI_GATEWAY_DAILY_LIMIT'), 200, 'AI_GATEWAY_DAILY_LIMIT');
    this.calls = new Counter({
      name: 'fodip_api_ai_calls_total',
      help: 'AI gateway calls, labelled by purpose and outcome.',
      labelNames: ['purpose', 'outcome'],
      registers: [metrics.registry],
    });
  }

  /**
   * `purpose` is a fixed code label, never user data. `parse` is the deterministic control of the
   * answer: it returns null for anything the caller would not accept from a human either.
   */
  async suggest<T>(
    purpose: string,
    request: StructuredAiRequest,
    parse: (data: Record<string, unknown>) => T | null,
  ): Promise<AiSuggestion<T>> {
    const correlationId = randomUUID();
    const startedAt = Date.now();
    const result = await this.run(request, correlationId);
    const value = result.ok ? safeParse(parse, result.data) : null;
    const failure: AiFailure | null = result.ok ? (value === null ? 'INVALID_OUTPUT' : null) : result.failure;
    const outcome = failure ?? 'SUGGESTION';

    this.calls.inc({ purpose, outcome });
    // Neither the content sent, nor the answer, nor the account is logged.
    if (failure !== 'DISABLED') {
      this.logger.log(`ai_call purpose=${purpose} outcome=${outcome} durationMs=${Date.now() - startedAt} correlationId=${correlationId}`);
    }
    if (failure || !result.ok) {
      return { status: 'MANUAL', reason: failure ?? 'UNAVAILABLE', correlationId, humanReviewRequired: true };
    }
    return { status: 'SUGGESTION', value: value as T, model: result.model, correlationId, humanReviewRequired: true };
  }

  private async run(request: StructuredAiRequest, correlationId: string) {
    if (this.provider === disabledAiProvider) return this.provider.structured(request, correlationId);
    // The storage forgets every counted call when a block ends: a block shorter than the window would reset the quota.
    const quota = await this.quotas.increment('ai-gateway', DAY_MS, this.dailyLimit, DAY_MS, 'ai-daily');
    // No hit counted: the storage is down and lets requests through, but an unlimited external call is not acceptable.
    if (quota.totalHits < 1 && !quota.isBlocked) return { ok: false as const, failure: 'UNAVAILABLE' as const };
    if (quota.totalHits > this.dailyLimit || quota.isBlocked) return { ok: false as const, failure: 'QUOTA_EXCEEDED' as const };
    return this.provider.structured(request, correlationId);
  }
}
