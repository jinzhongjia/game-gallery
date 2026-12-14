-- 0004：全栈多语言支持
--   1. 新增 app_i18n：按 (appid, lang) 存游戏名、类型、简介、评测等级文案
--   2. app_terms 增加 lang 列（developer/publisher 为 ''，genre 按 lang 分开存）
--   3. 新增 library_fills：按 (steamid, lang, cc) 记录补数据入队节流，切换语言时立即补齐

CREATE TABLE IF NOT EXISTS app_i18n (
  appid       INTEGER NOT NULL,
  lang        TEXT    NOT NULL,
  name        TEXT,
  genres      TEXT,
  short_desc  TEXT,
  score_desc  TEXT,
  updated_at  INTEGER NOT NULL,
  PRIMARY KEY (appid, lang)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS app_i18n_updated ON app_i18n(lang, updated_at);

-- 把已有数据迁移到 schinese
INSERT OR IGNORE INTO app_i18n (appid, lang, name, genres, short_desc, score_desc, updated_at)
SELECT a.appid, 'schinese', a.name, a.genres, a.short_desc, r.score_desc, a.updated_at
  FROM apps a
  LEFT JOIN app_reviews r ON r.appid = a.appid;

-- 重建 app_terms，主键加上 lang
CREATE TABLE IF NOT EXISTS app_terms_new (
  appid  INTEGER NOT NULL,
  kind   TEXT    NOT NULL CHECK (kind IN ('developer', 'publisher', 'genre')),
  lang   TEXT    NOT NULL DEFAULT '',
  name   TEXT    NOT NULL,
  pos    INTEGER NOT NULL,
  PRIMARY KEY (appid, kind, lang, name)
) WITHOUT ROWID;

INSERT OR IGNORE INTO app_terms_new (appid, kind, lang, name, pos)
SELECT appid, kind, CASE WHEN kind = 'genre' THEN 'schinese' ELSE '' END, name, pos
  FROM app_terms;

DROP TABLE app_terms;
ALTER TABLE app_terms_new RENAME TO app_terms;
CREATE INDEX IF NOT EXISTS app_terms_kind_name ON app_terms(kind, lang, name);

-- 按语言和地区记录每个用户的补数据入队时间
CREATE TABLE IF NOT EXISTS library_fills (
  steamid    TEXT    NOT NULL,
  lang       TEXT    NOT NULL,
  cc         TEXT    NOT NULL,
  queued_at  INTEGER NOT NULL,
  PRIMARY KEY (steamid, lang, cc)
) WITHOUT ROWID;

INSERT OR IGNORE INTO library_fills (steamid, lang, cc, queued_at)
SELECT steamid, 'schinese', 'cn', fill_queued_at
  FROM libraries
 WHERE fill_queued_at IS NOT NULL;
