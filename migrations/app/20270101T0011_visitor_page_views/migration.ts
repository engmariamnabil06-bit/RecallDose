#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/7ef3e10d456f58914d885cd9ab8ebc841513f3c7e00ceb0ce5f71fab1cdd949e/contract';
import startContract from '../../snapshots/7ef3e10d456f58914d885cd9ab8ebc841513f3c7e00ceb0ce5f71fab1cdd949e/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/d7d9ab45cd7dddf24617c6b69f7fd54d4700eb216de5226b2b2feeac486259ad/contract';
import endContract from '../../snapshots/d7d9ab45cd7dddf24617c6b69f7fd54d4700eb216de5226b2b2feeac486259ad/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, fn, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'PageVisit',
        columns: [
          col('createdAt', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('path', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('visitorKey', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createIndex({
        schema: 'public',
        table: 'PageVisit',
        index: 'PageVisit_createdAt_idx_9575dbd7',
        columns: ['createdAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'PageVisit',
        index: 'PageVisit_path_idx_a72f861c',
        columns: ['path'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'PageVisit',
        index: 'PageVisit_visitorKey_createdAt_idx_d59ef7be',
        columns: ['visitorKey', 'createdAt'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
