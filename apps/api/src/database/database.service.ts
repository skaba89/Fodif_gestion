import { Injectable, Logger, OnModuleDestroy, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name);
  private readonly pool: Pool | null;

  constructor(config: ConfigService) {
    const connectionString = config.get<string>('DATABASE_URL');
    const sslSetting = config.get<string>('DATABASE_SSL');
    const automaticSsl = connectionString ? this.shouldUseSsl(connectionString) : false;
    const useSsl = sslSetting === 'true' || (sslSetting !== 'false' && automaticSsl);
    this.pool = connectionString
      ? new Pool({
          connectionString,
          max: 10,
          idleTimeoutMillis: 30_000,
          connectionTimeoutMillis: 5_000,
          ssl: useSsl ? { rejectUnauthorized: true } : undefined,
          // Measured under load: compiling each analytical plan (JIT) cost more than running it.
          onConnect: async (client) => { await client.query('SET jit = off'); },
        })
      : null;
    // Without a listener, Node treats a cut connection as an uncaught exception and stops the API.
    // 'connect' covers the connections in use by a transaction, which the pool no longer watches.
    this.pool?.on('error', this.connectionLost);
    this.pool?.on('connect', (client) => client.on('error', this.connectionLost));
  }

  private readonly connectionLost = (error: Error) => this.logger.warn(`PostgreSQL connection lost: ${error.message}`);

  async query<T extends QueryResultRow = QueryResultRow>(text: string, values: unknown[] = []): Promise<QueryResult<T>> {
    if (!this.pool) {
      throw new ServiceUnavailableException('Database connection is not configured');
    }
    return this.pool.query<T>(text, values);
  }

  async ping(): Promise<boolean> {
    if (!this.pool) return false;
    const result = await this.pool.query<{ ok: number }>('SELECT 1 AS ok');
    return result.rows[0]?.ok === 1;
  }

  async transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    if (!this.pool) throw new ServiceUnavailableException('Database connection is not configured');
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool?.end();
  }

  private shouldUseSsl(connectionString: string): boolean {
    return !connectionString.includes('localhost') && !connectionString.includes('127.0.0.1');
  }
}
