import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";

const sql = (f: string) => readFileSync(new URL(`../migrations/${f}`, import.meta.url), "utf8");

describe("0003_split_tables", () => {
  it("carries old libraries and joined names over", () => {
    const db = new DatabaseSync(":memory:");
    db.exec(sql("0001_init.sql"));
    db.exec(sql("0002_details_achievements.sql"));
    const games = [
      { appid: 620, name: "Portal 2", playtime: 1200, playtime_2weeks: 60, last_played: 1700000000, icon: "abc" },
      { appid: 440, name: "Team Fortress 2", playtime: 9000 },
    ];
    db.prepare(`INSERT INTO libraries (steamid, visible, game_count, games_json, synced_at) VALUES ('1', 1, 2, ?, 5)`).run(JSON.stringify(games));
    db.prepare(`INSERT INTO apps (appid, ok, name, updated_at, developers, publishers, genres)
                VALUES (620, 1, 'Portal 2', 1, 'Valve', 'Valve、Electronic Arts', '动作、冒险')`).run();

    db.exec(sql("0003_split_tables.sql"));

    expect(db.prepare(`SELECT appid, name, playtime, playtime_2weeks, last_played_at, icon FROM user_games ORDER BY appid`).all())
      .toEqual([
        { appid: 440, name: "Team Fortress 2", playtime: 9000, playtime_2weeks: 0, last_played_at: null, icon: null },
        { appid: 620, name: "Portal 2", playtime: 1200, playtime_2weeks: 60, last_played_at: 1700000000000, icon: "abc" },
      ]);
    expect(db.prepare(`SELECT kind, name, pos FROM app_terms ORDER BY kind, pos`).all()).toEqual([
      { kind: "developer", name: "Valve", pos: 1 },
      { kind: "genre", name: "动作", pos: 1 },
      { kind: "genre", name: "冒险", pos: 2 },
      { kind: "publisher", name: "Valve", pos: 1 },
      { kind: "publisher", name: "Electronic Arts", pos: 2 },
    ]);
    const cols = (t: string) => (db.prepare(`PRAGMA table_info(${t})`).all() as { name: string }[]).map((c) => c.name);
    expect(cols("libraries")).not.toContain("games_json");
    // apps 上拼好的字符串保留，当读取用的冗余；查过 appdetails 的游戏 Metacritic 算已知
    expect(db.prepare(`SELECT genres, metacritic_at FROM apps`).get()).toEqual({ genres: "动作、冒险", metacritic_at: 1 });
    expect(cols("apps")).toContain("cover_image");
  });
});

describe("0004_i18n", () => {
  it("migrates existing Chinese app data, terms, and fill throttle into i18n tables", () => {
    const db = new DatabaseSync(":memory:");
    db.exec(sql("0001_init.sql"));
    db.exec(sql("0002_details_achievements.sql"));
    db.exec(sql("0003_split_tables.sql"));
    db.prepare(`INSERT INTO libraries (steamid, visible, game_count, synced_at, fill_queued_at) VALUES ('1', 1, 1, 10, 20)`).run();
    db.prepare(`INSERT INTO apps (appid, ok, name, updated_at, developers, publishers, genres, short_desc)
                VALUES (620, 1, '传送门 2', 30, 'Valve', 'Valve', '动作、冒险', '传送门续作')`).run();
    db.prepare(`INSERT INTO app_reviews (appid, score, score_desc, positive, negative, total, updated_at)
                VALUES (620, 9, '好评如潮', 100, 1, 101, 30)`).run();
    db.prepare(`INSERT INTO app_terms (appid, kind, name, pos) VALUES (620, 'developer', 'Valve', 1), (620, 'genre', '动作', 1)`).run();

    db.exec(sql("0004_i18n.sql"));

    expect(db.prepare(`SELECT appid, lang, name, genres, short_desc, score_desc, updated_at FROM app_i18n`).all()).toEqual([
      { appid: 620, lang: "schinese", name: "传送门 2", genres: "动作、冒险", short_desc: "传送门续作", score_desc: "好评如潮", updated_at: 30 },
    ]);
    expect(db.prepare(`SELECT kind, lang, name, pos FROM app_terms ORDER BY kind, pos`).all()).toEqual([
      { kind: "developer", lang: "", name: "Valve", pos: 1 },
      { kind: "genre", lang: "schinese", name: "动作", pos: 1 },
    ]);
    expect(db.prepare(`SELECT steamid, lang, cc, queued_at FROM library_fills`).all()).toEqual([
      { steamid: "1", lang: "schinese", cc: "cn", queued_at: 20 },
    ]);
  });
});
