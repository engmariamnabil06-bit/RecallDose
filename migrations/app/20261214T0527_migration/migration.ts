#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/753159d8344344248588f68dad45f6286230b33a943ce64dacf4644a15ea7279/contract';
import startContract from '../../snapshots/753159d8344344248588f68dad45f6286230b33a943ce64dacf4644a15ea7279/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/bb1de73f4cb5246e168c235b08cafc95881fba9675f1d5967f1e20a4dab37ac1/contract';
import endContract from '../../snapshots/bb1de73f4cb5246e168c235b08cafc95881fba9675f1d5967f1e20a4dab37ac1/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, fn, lit, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'Figure',
        columns: [
          col('attributionRequired', 'bool', {
            notNull: true,
            default: lit(true),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('bytes', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('createdAt', 'timestamptz', {
            notNull: true,
            default: fn('now()'),
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('credit', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('creditUrl', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('fileId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('height', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('indexOnPage', 'int4', {
            notNull: true,
            default: lit(1),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('licence', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('licenceUrl', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('modified', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('page', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('source', 'text', {
            notNull: true,
            default: lit('OWN_MATERIAL'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('storageKey', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
          col('userId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('width', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.addColumn({
        schema: 'public',
        table: 'StudyCard',
        column: col('figureId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'StudyCard',
        column: col('mnemonic', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addUnique({
        schema: 'public',
        table: 'Figure',
        constraint: 'Figure_storageKey_key',
        columns: ['storageKey'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Figure',
        index: 'Figure_fileId_idx_9a9e456b',
        columns: ['fileId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Figure',
        index: 'Figure_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Figure',
        index: 'Figure_userId_page_idx_26155edb',
        columns: ['userId', 'page'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'StudyCard',
        index: 'StudyCard_figureId_idx_24de9ce6',
        columns: ['figureId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Figure',
        foreignKey: {
          name: 'Figure_fileId_fkey',
          columns: ['fileId'],
          references: { schema: 'public', table: 'File', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Figure',
        foreignKey: {
          name: 'Figure_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'StudyCard',
        foreignKey: {
          name: 'StudyCard_figureId_fkey',
          columns: ['figureId'],
          references: { schema: 'public', table: 'Figure', columns: ['id'] },
          onDelete: 'setNull',
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
