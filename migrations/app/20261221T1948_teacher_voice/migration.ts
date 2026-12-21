#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/1a584f5e6f7c10982395aaef59687aa31db7397ee61faa0e511c93a805eb5ded/contract';
import endContract from '../../snapshots/1a584f5e6f7c10982395aaef59687aa31db7397ee61faa0e511c93a805eb5ded/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/d97fb99cd1db5efcaa9c9af3ceed03627025e7500907ab463ef425a22613c3c9/contract';
import startContract from '../../snapshots/d97fb99cd1db5efcaa9c9af3ceed03627025e7500907ab463ef425a22613c3c9/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    // The student's teacher voice. One nullable text column: nothing is dropped,
    // nothing is rewritten, and a row that has never chosen reads as null and
    // falls back to the voice its account id maps to.
    return [
      this.addColumn({
        schema: 'public',
        table: 'Profile',
        column: col('teacherVoice', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
