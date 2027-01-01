export const AI_PROVIDER = Symbol('AI_PROVIDER');

export interface StructuredAiRequest {
  /** Registered with the gateway operator, which also pins the schema and the instructions by SHA-256. */
  schemaId: string;
  schemaVersion: number;
  jsonSchema: Record<string, unknown>;
  instructions: string;
  content: string;
  maxTokens?: number;
}

export type AiFailure =
  | 'DISABLED' | 'QUOTA_EXCEEDED' | 'CIRCUIT_OPEN' | 'TIMEOUT' | 'NETWORK'
  | 'RATE_LIMITED' | 'UNAVAILABLE' | 'REFUSED' | 'INVALID_OUTPUT';

export type AiProviderResult =
  | { ok: true; data: Record<string, unknown>; model: string }
  | { ok: false; failure: AiFailure };

export interface AiProvider {
  structured(request: StructuredAiRequest, correlationId: string): Promise<AiProviderResult>;
}

/** Default provider: nothing leaves the API. */
export const disabledAiProvider: AiProvider = {
  structured: () => Promise.resolve({ ok: false, failure: 'DISABLED' }),
};
