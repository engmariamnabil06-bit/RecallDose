#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/6b62d1dc6bbadeb1d162e7b7e0098a4676ff39257eef4da3e62cbfad63c772a4/contract';
import endContract from '../../snapshots/6b62d1dc6bbadeb1d162e7b7e0098a4676ff39257eef4da3e62cbfad63c772a4/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/bb1de73f4cb5246e168c235b08cafc95881fba9675f1d5967f1e20a4dab37ac1/contract';
import startContract from '../../snapshots/bb1de73f4cb5246e168c235b08cafc95881fba9675f1d5967f1e20a4dab37ac1/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, fn, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'AiEngineEvent',
        columns: [
          col('createdAt', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('fromEngine', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('metadata', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('notifiedAt', 'timestamptz', { codecRef: { codecId: 'pg/timestamptz-temporal@1' } }),
          col('reason', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('toEngine', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('userId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createIndex({
        schema: 'public',
        table: 'AiEngineEvent',
        index: 'AiEngineEvent_createdAt_idx_9575dbd7',
        columns: ['createdAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'AiEngineEvent',
        index: 'AiEngineEvent_notifiedAt_idx_e314c63c',
        columns: ['notifiedAt'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
