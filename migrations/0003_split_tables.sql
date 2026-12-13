-- 0003：按设计评审拆表
--   1. 游戏库从一整段 JSON 拆成一人一游戏一行（user_games），libraries 只留同步状态
--   2. 开发商、发行商、类型另存一份到 app_terms，一个名字一行，方便以后按它们筛选；
--      apps 上「、」拼好的那三列保留，当冗余的展示缓存，读游戏库时不用再拼
--   3. 时间统一成毫秒：最后游玩时间从 unix 秒换成毫秒
--   4. 过期会话按 expires_at 定时清理，给它加索引
--   5. 商店数据改成批量接口抓：存官方给的封面图地址、标签名字表，Metacritic 单独慢慢补

-- 1. 用户拥有的游戏：一人一游戏一行
CREATE TABLE IF NOT EXISTS user_games (
  steamid          TEXT    NOT NULL,
  appid            INTEGER NOT NULL,
  name             TEXT    NOT NULL,          -- GetOwnedGames 给的名字；商店详情还没抓到时也能显示
  playtime         INTEGER,                   -- 总时长，分钟；用户把时长设为私密时为 NULL
  playtime_2weeks  INTEGER NOT NULL DEFAULT 0,-- 最近两周时长，分钟
  last_played_at   INTEGER,                   -- 最后游玩时间，毫秒；没玩过为 NULL
  icon             TEXT,                      -- 小图标的 hash
  PRIMARY KEY (steamid, appid)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS user_games_appid ON user_games(appid);

INSERT OR IGNORE INTO user_games (steamid, appid, name, playtime, playtime_2weeks, last_played_at, icon)
SELECT l.steamid,
       json_extract(j.value, '$.appid'),
       COALESCE(json_extract(j.value, '$.name'), CAST(json_extract(j.value, '$.appid') AS TEXT)),
       json_extract(j.value, '$.playtime'),
       COALESCE(json_extract(j.value, '$.playtime_2weeks'), 0),
       json_extract(j.value, '$.last_played') * 1000,
       json_extract(j.value, '$.icon')
  FROM libraries l, json_each(l.games_json) j
 WHERE json_extract(j.value, '$.appid') > 0;

ALTER TABLE libraries DROP COLUMN games_json;

-- 2. 游戏的开发商、发行商、类型：一个名字一行，pos 保留商店给的顺序（第一个类型当主类型）
CREATE TABLE IF NOT EXISTS app_terms (
  appid  INTEGER NOT NULL,
  kind   TEXT    NOT NULL CHECK (kind IN ('developer', 'publisher', 'genre')),
  name   TEXT    NOT NULL,
  pos    INTEGER NOT NULL,
  PRIMARY KEY (appid, kind, name)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS app_terms_kind_name ON app_terms(kind, name);

INSERT OR IGNORE INTO app_terms (appid, kind, name, pos)
WITH RECURSIVE split(appid, kind, name, rest, pos) AS (
  SELECT appid, 'developer', '', developers || '、', 0 FROM apps WHERE developers IS NOT NULL AND developers <> ''
  UNION ALL
  SELECT appid, 'publisher', '', publishers || '、', 0 FROM apps WHERE publishers IS NOT NULL AND publishers <> ''
  UNION ALL
  SELECT appid, 'genre', '', genres || '、', 0 FROM apps WHERE genres IS NOT NULL AND genres <> ''
  UNION ALL
  SELECT appid, kind, substr(rest, 1, instr(rest, '、') - 1), substr(rest, instr(rest, '、') + 1), pos + 1
    FROM split WHERE rest <> ''
)
SELECT appid, kind, trim(name), pos FROM split WHERE pos > 0 AND trim(name) <> '';


-- 4. 过期会话清理用
CREATE INDEX IF NOT EXISTS sessions_expires ON sessions(expires_at);

-- 5. 批量接口（IStoreBrowseService/GetItems）给的图片地址带版本号或哈希路径，猜不出来，存下来直接用
ALTER TABLE apps ADD COLUMN cover_image  TEXT;     -- 竖版封面 600x900
ALTER TABLE apps ADD COLUMN hero_image   TEXT;     -- 不带字的宣传大图
ALTER TABLE apps ADD COLUMN metacritic_at INTEGER; -- Metacritic 只有 appdetails 有，后台慢慢补；NULL = 还没查过

-- Steam 标签 id 到名字（按语言）。批量接口只给标签 id，类型用前几个标签的名字
CREATE TABLE IF NOT EXISTS tags (
  lang        TEXT    NOT NULL,
  tagid       INTEGER NOT NULL,
  name        TEXT    NOT NULL,
  updated_at  INTEGER NOT NULL,
  PRIMARY KEY (lang, tagid)
) WITHOUT ROWID;

-- 已经用 appdetails 抓过的游戏，Metacritic 也一起拿到了，不用再补
UPDATE apps SET metacritic_at = updated_at WHERE ok = 1;
CREATE INDEX IF NOT EXISTS apps_metacritic_at ON apps(metacritic_at) WHERE ok = 1;
