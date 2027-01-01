import { isIP } from 'node:net';
import { AiFailure, AiProvider, AiProviderResult, StructuredAiRequest } from './ai-provider';
import { CircuitBreaker } from './circuit-breaker';

export interface DsigAiOptions {
  baseUrl: string;
  apiKey: string;
  timeoutMs: number;
  breaker?: CircuitBreaker;
}

const MAX_RESPONSE_BYTES = 256 * 1024;
const MAX_RETRY_WAIT_MS = 5_000;
/** Failures of the service itself. A refused request says nothing about its health. */
const BREAKING: readonly AiFailure[] = ['TIMEOUT', 'NETWORK', 'UNAVAILABLE'];

/** Plain HTTP would expose file content and the key: only a loopback or private address may use it. */
export function assertPrivateOrTls(baseUrl: string): string {
  const url = new URL(baseUrl);
  if (url.username || url.password || url.search || url.hash) {
    throw new Error('AI_GATEWAY_URL must not carry credentials, a query or a fragment');
  }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const privateHost = host === 'localhost' || host === '::1' || (isIP(host) === 4
    && /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host));
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && privateHost)) {
    throw new Error('AI_GATEWAY_URL must use HTTPS, or HTTP on a loopback or private address');
  }
  return url.href.replace(/\/+$/, '');
}

/** Client of the DSIG AI Gateway `/v1/structured` contract. No other engine is ever tried. */
export class DsigAiProvider implements AiProvider {
  private readonly baseUrl: string;
  private readonly breaker: CircuitBreaker;

  constructor(private readonly options: DsigAiOptions) {
    this.baseUrl = assertPrivateOrTls(options.baseUrl);
    if (options.apiKey.length < 32) throw new Error('AI_GATEWAY_KEY must contain at least 32 characters');
    this.breaker = options.breaker ?? new CircuitBreaker();
  }

  async structured(request: StructuredAiRequest, correlationId: string): Promise<AiProviderResult> {
    if (!this.breaker.tryAcquire()) return { ok: false, failure: 'CIRCUIT_OPEN' };
    const result = await this.call(request, correlationId);
    if (!result.ok && BREAKING.includes(result.failure)) this.breaker.failure();
    else this.breaker.success();
    return result;
  }

  private async call(request: StructuredAiRequest, correlationId: string): Promise<AiProviderResult> {
    const signal = AbortSignal.timeout(this.options.timeoutMs);
    const deadline = Date.now() + this.options.timeoutMs;
    try {
      const first = await this.send(request, correlationId, signal);
      // Only a 429 guarantees that nothing was processed. A 503 is never replayed (gateway contract).
      if (first.status !== 429) return await this.read(first, request);
      const quota = await this.errorCode(first) === 'quota_exceeded';
      const wait = Number(first.headers.get('retry-after') ?? 1) * 1000;
      if (quota) return { ok: false, failure: 'QUOTA_EXCEEDED' };
      if (!(wait >= 0 && wait <= MAX_RETRY_WAIT_MS) || Date.now() + wait >= deadline) {
        return { ok: false, failure: 'RATE_LIMITED' };
      }
      await new Promise((resolve) => setTimeout(resolve, wait));
      return await this.read(await this.send(request, correlationId, signal), request);
    } catch {
      return { ok: false, failure: signal.aborted ? 'TIMEOUT' : 'NETWORK' };
    }
  }

  private send(request: StructuredAiRequest, correlationId: string, signal: AbortSignal): Promise<Response> {
    return fetch(`${this.baseUrl}/v1/structured`, {
      method: 'POST',
      redirect: 'error',
      signal,
      headers: {
        Authorization: `Bearer ${this.options.apiKey}`,
        'Content-Type': 'application/json',
        'X-Request-ID': correlationId,
      },
      body: JSON.stringify({
        schema_id: request.schemaId,
        schema_version: request.schemaVersion,
        json_schema: request.jsonSchema,
        instructions: request.instructions,
        messages: [{ role: 'user', content: request.content }],
        max_tokens: request.maxTokens ?? 512,
      }),
    });
  }

  private async read(response: Response, request: StructuredAiRequest): Promise<AiProviderResult> {
    if (!response.ok) {
      const code = await this.errorCode(response);
      if (response.status === 429) return { ok: false, failure: code === 'quota_exceeded' ? 'QUOTA_EXCEEDED' : 'RATE_LIMITED' };
      if (response.status >= 500) return { ok: false, failure: 'UNAVAILABLE' };
      return { ok: false, failure: code === 'output_invalid' || code === 'output_truncated' ? 'INVALID_OUTPUT' : 'REFUSED' };
    }
    const body = await this.json(response);
    const data = body?.data;
    if (!data || typeof data !== 'object' || Array.isArray(data) || typeof body?.model !== 'string'
      || body.schema_id !== request.schemaId || body.schema_version !== request.schemaVersion) {
      return { ok: false, failure: 'INVALID_OUTPUT' };
    }
    return { ok: true, data: data as Record<string, unknown>, model: body.model };
  }

  private async errorCode(response: Response): Promise<string | undefined> {
    const error = (await this.json(response))?.error as { code?: unknown } | undefined;
    return typeof error?.code === 'string' ? error.code : undefined;
  }

  /** Bounded read; undefined when the body is too large or is not a JSON object. */
  private async json(response: Response): Promise<Record<string, unknown> | undefined> {
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of response.body ?? []) {
      size += chunk.byteLength;
      if (size > MAX_RESPONSE_BYTES) return undefined;
      chunks.push(chunk);
    }
    try {
      const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      return parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : undefined;
    } catch {
      return undefined;
    }
  }
}
