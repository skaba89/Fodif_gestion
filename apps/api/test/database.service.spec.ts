import { EventEmitter } from 'node:events';
import { ConfigService } from '@nestjs/config';
import { Pool } from 'pg';
import { DatabaseService } from '../src/database/database.service';

describe('DatabaseService', () => {
  it('survives the loss of an idle connection and of a connection in use', async () => {
    const service = new DatabaseService(new ConfigService({ DATABASE_URL: 'postgresql://localhost/none' }));
    const { pool } = service as unknown as { pool: Pool };
    const client = new EventEmitter();
    pool.emit('connect', client as never);

    // An 'error' event without a listener throws: it would stop the process.
    expect(() => pool.emit('error', new Error('terminating connection'), client as never)).not.toThrow();
    expect(() => client.emit('error', new Error('Connection terminated unexpectedly'))).not.toThrow();
    await service.onModuleDestroy();
  });
});
