#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/6b62d1dc6bbadeb1d162e7b7e0098a4676ff39257eef4da3e62cbfad63c772a4/contract';
import startContract from '../../snapshots/6b62d1dc6bbadeb1d162e7b7e0098a4676ff39257eef4da3e62cbfad63c772a4/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/d97fb99cd1db5efcaa9c9af3ceed03627025e7500907ab463ef425a22613c3c9/contract';
import endContract from '../../snapshots/d97fb99cd1db5efcaa9c9af3ceed03627025e7500907ab463ef425a22613c3c9/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropCheckConstraint({
        schema: 'public',
        table: 'Question',
        constraint: 'Question_type_check_e0f687fd',
      }),
      this.addColumn({
        schema: 'public',
        table: 'Answer',
        column: col('feedback', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Answer',
        column: col('gradingState', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Answer',
        column: col('maxScore', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Answer',
        column: col('missedPoints', 'text[]', { codecRef: { codecId: 'pg/text@1', many: true } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Answer',
        column: col('score', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Answer',
        column: col('textAnswer', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Question',
        column: col('markingPoints', 'text[]', { codecRef: { codecId: 'pg/text@1', many: true } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Question',
        column: col('modelAnswer', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'Answer',
        constraint: 'Answer_missedPoints_elem_not_null_fbb8e2fc',
        expression: 'array_position("missedPoints", NULL) IS NULL',
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'Question',
        constraint: 'Question_markingPoints_elem_not_null_f31d8473',
        expression: 'array_position("markingPoints", NULL) IS NULL',
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'Question',
        constraint: 'Question_type_check_c1d6ed92',
        expression:
          "\"type\" IN ('SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'TRUE_FALSE', 'SHORT_ANSWER')",
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
