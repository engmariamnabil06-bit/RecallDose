#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/33beac41a194fb75a2450925b8db882dd730d4c1896e416ed42aa49c39acac58/contract';
import startContract from '../../snapshots/33beac41a194fb75a2450925b8db882dd730d4c1896e416ed42aa49c39acac58/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/753159d8344344248588f68dad45f6286230b33a943ce64dacf4644a15ea7279/contract';
import endContract from '../../snapshots/753159d8344344248588f68dad45f6286230b33a943ce64dacf4644a15ea7279/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, fn, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'ExamDate',
        columns: [
          col('createdAt', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('examDate', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('subject', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('title', 'text', { codecRef: { codecId: 'pg/text@1' } }),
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
        table: 'ExamDate',
        constraint: 'ExamDate_userId_examDate_key',
        columns: ['userId', 'examDate'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'ExamDate',
        index: 'ExamDate_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'ExamDate',
        foreignKey: {
          name: 'ExamDate_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
