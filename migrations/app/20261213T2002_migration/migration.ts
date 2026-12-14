#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/33beac41a194fb75a2450925b8db882dd730d4c1896e416ed42aa49c39acac58/contract';
import endContract from '../../snapshots/33beac41a194fb75a2450925b8db882dd730d4c1896e416ed42aa49c39acac58/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/9e6d4d170678be8225b05c7c63f4b54e4827902b1b2c19b39b0acd5f0be03413/contract';
import startContract from '../../snapshots/9e6d4d170678be8225b05c7c63f4b54e4827902b1b2c19b39b0acd5f0be03413/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, fn, lit, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'AiUsage',
        columns: [
          col('createdAt', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('period', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('requests', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('updatedAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('userId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addUnique({
        schema: 'public',
        table: 'AiUsage',
        constraint: 'AiUsage_userId_period_key',
        columns: ['userId', 'period'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'AiUsage',
        index: 'AiUsage_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'AiUsage',
        foreignKey: {
          name: 'AiUsage_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
