// 用 Node 自带的 SQLite 模拟 D1，跑真实的迁移和 SQL（包括 json_each）
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

type Val = string | number | null;

class FakeStatement {
  constructor(private db: DatabaseSync, private sql: string, private params: Val[] = []) {}
  bind(...params: unknown[]) {
    return new FakeStatement(this.db, this.sql, params.map((p) => (p === undefined ? null : (p as Val))));
  }
  async run() {
    const r = this.db.prepare(this.sql).run(...this.params);
    return { success: true, meta: { changes: Number(r.changes) } };
  }
  async first<T>(): Promise<T | null> {
    return (this.db.prepare(this.sql).get(...this.params) as T | undefined) ?? null;
  }
  async all<T>(): Promise<{ results: T[]; success: true }> {
    return { results: this.db.prepare(this.sql).all(...this.params) as T[], success: true };
  }
  runSync() {
    this.db.prepare(this.sql).run(...this.params);
  }
}

export function fakeD1() {
  const db = new DatabaseSync(":memory:");
  const dir = fileURLToPath(new URL("../migrations/", import.meta.url));
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) db.exec(readFileSync(dir + f, "utf8"));
  const d1 = {
    prepare: (sql: string) => new FakeStatement(db, sql),
    async batch(stmts: FakeStatement[]) {
      db.exec("BEGIN");
      try {
        for (const s of stmts) s.runSync();
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
      return stmts.map(() => ({ success: true }));
    },
    raw: db,
  };
  return d1 as unknown as D1Database & { raw: DatabaseSync };
}
