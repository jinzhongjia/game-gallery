-- 详情页要用的商店字段（随 appdetails 一起抓，不多花请求）
ALTER TABLE apps ADD COLUMN developers   TEXT;   -- 用 "、" 连起来的名字
ALTER TABLE apps ADD COLUMN publishers   TEXT;
ALTER TABLE apps ADD COLUMN genres       TEXT;
ALTER TABLE apps ADD COLUMN release_year INTEGER;
ALTER TABLE apps ADD COLUMN short_desc   TEXT;

-- 补数据入队的节流：同一个用户 10 分钟内只入队一次
ALTER TABLE libraries ADD COLUMN fill_queued_at INTEGER;

-- 成就进度，按用户、按游戏缓存。只在打开详情页时拉
CREATE TABLE IF NOT EXISTS achievements (
  steamid     TEXT NOT NULL,
  appid       INTEGER NOT NULL,
  has_stats   INTEGER NOT NULL,      -- 0 = 这款游戏没有成就或读不到
  unlocked    INTEGER,
  total       INTEGER,
  updated_at  INTEGER NOT NULL,
  PRIMARY KEY (steamid, appid)
);
