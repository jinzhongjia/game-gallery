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
  /** D1 的 batch 对每条语句都返回 results；读语句返回行，写语句返回空数组 */
  runSync(): { success: true; results: unknown[] } {
    const st = this.db.prepare(this.sql);
    if (/^\s*(SELECT|WITH)\b/i.test(this.sql)) return { success: true, results: st.all(...this.params) };
    st.run(...this.params);
    return { success: true, results: [] };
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
        const out = stmts.map((s) => s.runSync());
        db.exec("COMMIT");
        return out;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
    raw: db,
  };
  return d1 as unknown as D1Database & { raw: DatabaseSync };
}
