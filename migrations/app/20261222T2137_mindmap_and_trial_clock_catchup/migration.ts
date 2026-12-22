#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/1a584f5e6f7c10982395aaef59687aa31db7397ee61faa0e511c93a805eb5ded/contract';
import startContract from '../../snapshots/1a584f5e6f7c10982395aaef59687aa31db7397ee61faa0e511c93a805eb5ded/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/cd8efd7cefc991bdbb46ee6d3178ff17828b5aeb66a4aef3798285f86356359e/contract';
import endContract from '../../snapshots/cd8efd7cefc991bdbb46ee6d3178ff17828b5aeb66a4aef3798285f86356359e/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  checkExpression,
  col,
  fn,
  lit,
  primaryKey,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'MindMap',
        columns: [
          col('createdAt', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('createdByUserId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('error', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('language', 'text', {
            notNull: true,
            default: lit('ar'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('mapJson', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('model', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('sourceCharacters', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('sourceFileId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('sourceLectureName', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('status', 'text', {
            notNull: true,
            default: lit('DRAFT'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('title', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'MindMap_status_check_c7044dde',
            "\"status\" IN ('DRAFT', 'READY', 'FAILED')",
          ),
        ],
      }),
      this.addColumn({
        schema: 'public',
        table: 'Subscription',
        column: col('trialClockStartAt', 'timestamptz', {
          codecRef: { codecId: 'pg/timestamptz-temporal@1' },
        }),
      }),
      this.createIndex({
        schema: 'public',
        table: 'MindMap',
        index: 'MindMap_createdByUserId_createdAt_idx_c7fac170',
        columns: ['createdByUserId', 'createdAt'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'MindMap',
        index: 'MindMap_sourceFileId_idx_ed7a4057',
        columns: ['sourceFileId'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
