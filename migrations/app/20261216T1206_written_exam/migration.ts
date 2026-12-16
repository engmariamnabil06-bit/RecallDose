#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/577b774ebe5fe66744f2a00dcf407a03808ef8eb6f1ad920c74d394bca681ad0/contract';
import endContract from '../../snapshots/577b774ebe5fe66744f2a00dcf407a03808ef8eb6f1ad920c74d394bca681ad0/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/bb1de73f4cb5246e168c235b08cafc95881fba9675f1d5967f1e20a4dab37ac1/contract';
import startContract from '../../snapshots/bb1de73f4cb5246e168c235b08cafc95881fba9675f1d5967f1e20a4dab37ac1/contract.json' with { type: 'json' };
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
