-- 用户
CREATE TABLE IF NOT EXISTS users (
  steamid     TEXT PRIMARY KEY,
  persona     TEXT,
  avatar      TEXT,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

-- 会话：只存 token 的 SHA-256，不存明文
CREATE TABLE IF NOT EXISTS sessions (
  token_hash  TEXT PRIMARY KEY,
  steamid     TEXT NOT NULL,
  expires_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_steamid ON sessions(steamid);

-- 每个用户的游戏库整体存成一行 JSON：一次同步只写 1 行，省 D1 免费版每天 10 万行的写入额度
CREATE TABLE IF NOT EXISTS libraries (
  steamid     TEXT PRIMARY KEY,
  visible     INTEGER NOT NULL,       -- 1 = 能读到库，0 = 游戏详情不公开
  game_count  INTEGER NOT NULL,
  games_json  TEXT NOT NULL,          -- [{appid,name,playtime,last_played,icon}]
  synced_at   INTEGER NOT NULL
);

-- 全站共享的游戏数据，不按用户存
CREATE TABLE IF NOT EXISTS apps (
  appid        INTEGER PRIMARY KEY,
  ok           INTEGER NOT NULL,      -- 0 = 商店返回 success:false（下架或地区不可见）
  name         TEXT,
  header_image TEXT,
  metacritic   INTEGER,
  is_free      INTEGER,
  updated_at   INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS app_prices (
  appid       INTEGER NOT NULL,
  cc          TEXT NOT NULL,
  currency    TEXT,
  initial     INTEGER,                -- 以分为单位
  final       INTEGER,
  discount    INTEGER,
  formatted   TEXT,
  updated_at  INTEGER NOT NULL,
  PRIMARY KEY (appid, cc)
);
CREATE INDEX IF NOT EXISTS app_prices_updated ON app_prices(updated_at);

CREATE TABLE IF NOT EXISTS app_reviews (
  appid        INTEGER PRIMARY KEY,
  score        INTEGER,
  score_desc   TEXT,
  positive     INTEGER,
  negative     INTEGER,
  total        INTEGER,
  updated_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS app_reviews_updated ON app_reviews(updated_at);
