/* 前端多语言状态与双语词典（zh / en） */
import { createSignal } from "solid-js";

export type Locale = "zh" | "en";

const STORAGE_KEY = "gg_lang";

function detectLocale(): Locale {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "zh" || saved === "en") return saved;
  } catch { /* 无痕或禁用存储 */ }
  const langs = typeof navigator !== "undefined" ? (navigator.languages?.length ? navigator.languages : [navigator.language]) : [];
  for (const l of langs) {
    if (!l) continue;
    const s = l.toLowerCase();
    if (s.startsWith("zh")) return "zh";
    if (s.startsWith("en")) return "en";
  }
  return "zh";
}

const [locale, setLocaleSignal] = createSignal<Locale>(detectLocale());
export { locale };

export function bcp47(l: Locale = locale()): string {
  return l === "zh" ? "zh-CN" : "en-US";
}

export function fmtNum(n: number, l: Locale = locale()): string {
  return n.toLocaleString(bcp47(l));
}

export function applyDocLocale(l: Locale) {
  if (typeof document === "undefined") return;
  document.documentElement.lang = l === "zh" ? "zh-CN" : "en";
  document.title = DICT[l].pageTitle;
}

export function setLocale(l: Locale) {
  if (l === locale()) return;
  setLocaleSignal(l);
  try { localStorage.setItem(STORAGE_KEY, l) } catch { /* ignore */ }
  applyDocLocale(l);
}

const REVIEW_TIERS: Record<Locale, Record<number, string>> = {
  zh: {
    9: "好评如潮",
    8: "特别好评",
    7: "好评",
    6: "多半好评",
    5: "褒贬不一",
    4: "多半差评",
    3: "差评",
    2: "特别差评",
    1: "差评如潮",
  },
  en: {
    9: "Overwhelmingly Positive",
    8: "Very Positive",
    7: "Positive",
    6: "Mostly Positive",
    5: "Mixed",
    4: "Mostly Negative",
    3: "Negative",
    2: "Very Negative",
    1: "Overwhelmingly Negative",
  },
};

export function reviewTierName(score: number | null, l: Locale = locale()): string | null {
  if (score === null) return null;
  return REVIEW_TIERS[l][score] ?? null;
}

const DICT = {
  zh: {
    pageTitle: "游戏陈列馆",
    boot: {
      opening: "正在打开你的陈列馆…",
      firstSync: "第一次进来，正在从 Steam 读你的游戏库…",
      reloading: "正在重新读取…",
      loadFailed: "读取游戏库失败，刷新一下再试",
      notLoaded: "还没能读到你的游戏库",
      serviceDown: "服务暂时不可用，刷新一下再试",
    },
    login: {
      title: "把你的 Steam 游戏库摆成一面实体陈列墙",
      desc: "每款游戏是一盒卡带、一张光盘或一个光盘盒，带着价格、评测和你的游玩时长。可以横排、围成一圈，或者像多米诺一样一片片翻。",
      error: "登录没有完成，再试一次。",
      cta: "用 Steam 登录",
      sub: "登录在 Steam 官网完成，本站拿不到你的密码，只拿到你的 Steam ID。本站与 Valve 和 Steam 无关。",
    },
    priv: {
      title: "你的游戏库还不公开",
      desc: "Steam 只在“游戏详情”设为公开时才给出游戏库。改一下再回来：",
      step1: "在 Steam 里打开你的个人资料，点“编辑个人资料”",
      step2: "进入“隐私设置”",
      step3: "把“我的个人资料”和“游戏详情”都设为“公开”",
      retry: "我改好了，重新读取",
      logout: "退出登录",
      sub: "改完后 Steam 有时要过几分钟才生效。",
    },
    top: {
      accountMenu: "账号菜单",
      resync: "重新同步游戏库",
      logout: "退出登录",
      deleteData: "删除我在本站的数据",
      collection: (name?: string | null) => (name || "我") + " 的收藏",
      sub: (total: number, played: number, pending: number) =>
        `${fmtNum(total, "zh")} 款游戏 · 玩过 ${fmtNum(played, "zh")} 款` +
        (pending ? ` · 正在补价格和评分，还差 ${fmtNum(pending, "zh")} 款` : ""),
      filterLabel: "筛选",
      filterAll: "全部",
      filterPlayed: "玩过",
      filterSealed: "没玩过",
      filterSale: "打折中",
      shareAria: "生成分享图",
      langAria: "切换到英文",
      langButton: "EN",
      skinGroup: "实体样式",
      skinCart: "卡带",
      skinDisc: "光盘",
      skinCase: "光盘盒",
    },
    stage: {
      noWebgl: "这台设备没法显示 3D 画面，先用封面墙看。",
      ariaLabel: "游戏陈列。左右方向键换游戏，回车拿近看，Esc 放回去",
      emptyFilter: "这个筛选下没有游戏",
      emptyLib: "你的游戏库里还没有游戏",
      prevAria: "上一款",
      nextAria: "下一款",
      layoutGroup: "摆放方式",
      layRow: "横排",
      layRing: "环形",
      layDomino: "多米诺",
      closeCase: "合上",
      openCase: "打开盒子",
      flipDisc: "翻面",
      details: "查看详情",
      putBack: "放回去",
      webglLost: "3D 画面中断了，刷新一下就好",
    },
    cap: {
      neverPlayed: "还没玩过",
      lastPlayed: (agoText: string) => "最近游玩 " + agoText,
      playtime: "游玩时长",
      price: "价格",
      rating: "好评率",
      details: "查看详情",
    },
    detail: {
      ariaLabel: "游戏详情",
      back: "‹ 返回",
      coverAlt: (name: string) => name + " 的封面",
      year: (y: number) => y + " 年",
      devPub: (dev: string, pub: string) => (!dev ? "" : !pub || dev === pub ? dev : `${dev} 开发 · ${pub} 发行`),
      storePriceHeader: (cc: string) => "商店价格 · " + (cc === "cn" ? "国区" : cc === "us" ? "美区" : cc.toUpperCase() + " 区"),
      delisted: "已下架或本区不可见",
      noPrice: "没有标价",
      loading: "读取中",
      freeToPlay: "免费开玩",
      viewOnSteam: "在 Steam 商店查看 ↗",
      reviewsTitle: "用户评测",
      reviewsSummary: (pct: number, total: number, positive: number) =>
        `${pct}% 好评 · 共 ${fmtNum(total, "zh")} 篇，好评 ${fmtNum(positive, "zh")} 篇`,
      metacriticLabel: "Metacritic 媒体评分",
      metacriticPending: "Metacritic 评分还在获取",
      metacriticNone: "这款游戏没有 Metacritic 评分",
      yourRecord: "你的记录",
      totalPlaytime: "总游玩时长",
      lastTwoWeeks: "最近两周",
      recentPlayed: "最近游玩",
      unknown: "未知",
      achievements: "成就",
      achLoading: "正在读取成就",
      achErr: "成就暂时读不到",
      achNone: "这款游戏没有成就，或你的游戏详情不公开",
      achDone: (pct: number) => `完成了 ${pct}%`,
      achZero: "还没有解锁成就",
      descTitle: "简介",
      noDesc: "商店里没有简介",
      loadingDesc: "正在从商店读取…",
      infoTitle: "资料",
      developer: "开发商",
      publisher: "发行商",
      release: "发行",
      genres: "类型",
      sourcesSummary: "这些数据从哪来",
      sources: [
        "封面、简介、开发商、发行商、类型、发行日期、价格和折扣、Metacritic：Steam 商店，全站共用缓存，价格每天更新。",
        "评测等级、好评率、评测数：Steam 用户评测汇总，每周更新。",
        "总时长、最近两周、最近游玩：你同步游戏库时从 Steam 读取。",
        "成就进度：打开详情页时才去读，要求游戏详情公开，缓存 6 小时。",
        "头像和昵称：登录时从 Steam 读取。",
      ],
      footShort: "本站与 Valve 和 Steam 无关。",
      footFull: "游戏数据、价格和评测来自 Steam，价格按当前语言对应地区显示，每天更新。本站与 Valve 和 Steam 无关。",
    },
    share: {
      title: "分享图",
      close: "关闭",
      showHours: "显示游玩时长",
      showValue: "显示总价值",
      previewAlt: "分享图预览",
      drawing: "正在画…",
      saveNote: "长按或右键图片保存。",
      gamesCount: (n: number) => `${fmtNum(n, "zh")} 款游戏`,
      playedCount: (n: number) => `玩过 ${fmtNum(n, "zh")} 款`,
      totalHours: (h: number) => `共 ${fmtNum(h, "zh")} 小时`,
      playedHours: (h: string) => "玩了 " + h,
      mostPlayed: "最常玩",
      overwhelminglyPositive: "好评如潮",
      countBadge: (n: number) => `${fmtNum(n, "zh")} 款`,
      libraryValue: "库存总价值",
      todayPrices: "按今天的标价",
      canvasFoot: "数据来自 Steam · 本站与 Valve 和 Steam 无关",
    },
    art: {
      backFoot: "数据来自 Steam · 本站与 Valve 无关",
      scanQr: "扫码打开 Steam 商店页",
      manual: "操作说明",
      manualCard: "个人收藏卡",
      owner: "收藏者",
      ownerFallback: "我",
      playtime: "总游玩时长",
      lastTwoWeeks: "最近两周",
      lastPlayed: "上次游玩",
      achievements: "成就进度",
      achLoading: "正在读取成就…",
      achNone: "无成就统计或未公开",
      achDone: (pct: number) => `已解锁 ${pct}%`,
      achZero: "尚未解锁成就",
    },
    game: {
      delistedShort: "已下架",
      free: "免费",
      noReviews: "暂无评测",
      loading: "读取中",
      positivePct: (r: number) => `${r}% 好评`,
      private: "未公开",
      underOneHour: "不到 1 小时",
      hours: (h: number) => `${fmtNum(h, "zh")} 小时`,
      neverPlayed: "还没玩过",
      today: "今天",
      daysAgo: (d: number) => `${d} 天前`,
      weeksAgo: (w: number) => `${w} 周前`,
      monthsAgo: (m: number) => `${m} 个月前`,
      yearsAgo: (y: number) => `${y} 年前`,
      genreSep: "、",
    },
    actions: {
      syncTooSoon: (mins: number) => `刚同步过，${mins} 分钟后再试`,
      steamUnavailable: "Steam 暂时连不上，过一会儿再试",
      deleteConfirm: "删除后，你的登录、游戏库和成就记录都会从本站清掉，下次登录会重新同步。确定删除吗？",
      deleteFailed: "删除没有成功，再试一次",
      syncing: "正在同步…",
    },
  },
  en: {
    pageTitle: "Game Gallery",
    boot: {
      opening: "Opening your gallery…",
      firstSync: "First visit — loading your Steam library…",
      reloading: "Reloading your library…",
      loadFailed: "Couldn't load your library. Refresh to try again.",
      notLoaded: "Unable to read your library right now.",
      serviceDown: "Service temporarily unavailable. Refresh to try again.",
    },
    login: {
      title: "Display your Steam library as a physical collection",
      desc: "Every game becomes a cartridge, disc, or game case — complete with prices, reviews, and your playtime. Browse in a row, a ring, or flip through them like dominoes.",
      error: "Sign-in didn't complete. Please try again.",
      cta: "Sign in with Steam",
      sub: "Sign-in happens on Steam's official site. We never see your password — only your Steam ID. Not affiliated with Valve or Steam.",
    },
    priv: {
      title: "Your Steam library is private",
      desc: "Steam only shares your library when Game details are set to Public. Update your settings and come back:",
      step1: "Open your Steam profile and click Edit Profile",
      step2: "Go to Privacy Settings",
      step3: "Set both My profile and Game details to Public",
      retry: "Done, reload library",
      logout: "Sign out",
      sub: "Changes on Steam can take a few minutes to take effect.",
    },
    top: {
      accountMenu: "Account menu",
      resync: "Resync library",
      logout: "Sign out",
      deleteData: "Delete my data",
      collection: (name?: string | null) => (name ? `${name}'s Collection` : "My Collection"),
      sub: (total: number, played: number, pending: number) =>
        `${fmtNum(total, "en")} games · ${fmtNum(played, "en")} played` +
        (pending ? ` · Fetching store data (${fmtNum(pending, "en")} left)` : ""),
      filterLabel: "Filter",
      filterAll: "All",
      filterPlayed: "Played",
      filterSealed: "Unplayed",
      filterSale: "On Sale",
      shareAria: "Create share image",
      langAria: "Switch to Chinese",
      langButton: "中文",
      skinGroup: "Display style",
      skinCart: "Cartridge",
      skinDisc: "Disc",
      skinCase: "Case",
    },
    stage: {
      noWebgl: "3D view isn't available on this device — showing cover grid instead.",
      ariaLabel: "Game gallery. Use left and right arrow keys to browse, Enter to inspect, Esc to put back.",
      emptyFilter: "No games match this filter",
      emptyLib: "No games in your library yet",
      prevAria: "Previous game",
      nextAria: "Next game",
      layoutGroup: "Layout",
      layRow: "Row",
      layRing: "Ring",
      layDomino: "Domino",
      closeCase: "Close",
      openCase: "Open Case",
      flipDisc: "Flip",
      details: "Details",
      putBack: "Put Back",
      webglLost: "3D context was lost — refresh the page to restore it.",
    },
    cap: {
      neverPlayed: "Never played",
      lastPlayed: (agoText: string) => "Last played " + agoText,
      playtime: "Playtime",
      price: "Price",
      rating: "Positive",
      details: "View Details",
    },
    detail: {
      ariaLabel: "Game details",
      back: "‹ Back",
      coverAlt: (name: string) => `${name} cover`,
      year: (y: number) => String(y),
      devPub: (dev: string, pub: string) => (!dev ? "" : !pub || dev === pub ? dev : `Developed by ${dev} · Published by ${pub}`),
      storePriceHeader: (cc: string) => `Store Price · ${cc.toUpperCase()} Store`,
      delisted: "Delisted or unavailable in this region",
      noPrice: "No price listed",
      loading: "Loading",
      freeToPlay: "Free to Play",
      viewOnSteam: "View on Steam ↗",
      reviewsTitle: "User Reviews",
      reviewsSummary: (pct: number, total: number, positive: number) =>
        `${pct}% positive · ${fmtNum(total, "en")} reviews (${fmtNum(positive, "en")} positive)`,
      metacriticLabel: "Metacritic Score",
      metacriticPending: "Fetching Metacritic score…",
      metacriticNone: "No Metacritic score",
      yourRecord: "Your Activity",
      totalPlaytime: "Total Playtime",
      lastTwoWeeks: "Last 2 Weeks",
      recentPlayed: "Last Played",
      unknown: "Unknown",
      achievements: "Achievements",
      achLoading: "Loading achievements…",
      achErr: "Couldn't load achievements",
      achNone: "No achievements for this game, or your game details are private",
      achDone: (pct: number) => `${pct}% unlocked`,
      achZero: "No achievements unlocked yet",
      descTitle: "About",
      noDesc: "No description on Steam",
      loadingDesc: "Loading from Steam…",
      infoTitle: "Info",
      developer: "Developer",
      publisher: "Publisher",
      release: "Released",
      genres: "Genres",
      sourcesSummary: "Where this data comes from",
      sources: [
        "Covers, descriptions, developers, publishers, genres, release dates, prices, discounts, and Metacritic: Steam Store, cached site-wide and refreshed daily.",
        "Review tiers, positive ratings, and review counts: Steam user review summaries, refreshed weekly.",
        "Total playtime, last 2 weeks, and last played: read from Steam when you sync your library.",
        "Achievements: fetched on demand when opening details (requires public game details), cached for 6 hours.",
        "Avatar and display name: read from Steam when you sign in.",
      ],
      footShort: "Not affiliated with Valve or Steam.",
      footFull: "Game data, prices, and reviews come from Steam and refresh daily for the current region. Not affiliated with Valve or Steam.",
    },
    share: {
      title: "Share Image",
      close: "Close",
      showHours: "Show playtime",
      showValue: "Show library value",
      previewAlt: "Share image preview",
      drawing: "Rendering…",
      saveNote: "Long-press or right-click the image to save.",
      gamesCount: (n: number) => `${fmtNum(n, "en")} games`,
      playedCount: (n: number) => `${fmtNum(n, "en")} played`,
      totalHours: (h: number) => `${fmtNum(h, "en")} hrs total`,
      playedHours: (h: string) => "Played " + h,
      mostPlayed: "Most Played",
      overwhelminglyPositive: "Overwhelmingly Positive",
      countBadge: (n: number) => `${fmtNum(n, "en")}`,
      libraryValue: "Library Value",
      todayPrices: "At today's prices",
      canvasFoot: "Data from Steam · Not affiliated with Valve or Steam",
    },
    art: {
      backFoot: "Data from Steam · Not affiliated with Valve",
      scanQr: "Scan to open on Steam",
      manual: "MANUAL",
      manualCard: "COLLECTION CARD",
      owner: "COLLECTOR",
      ownerFallback: "Me",
      playtime: "PLAYTIME",
      lastTwoWeeks: "LAST 2 WEEKS",
      lastPlayed: "LAST PLAYED",
      achievements: "ACHIEVEMENTS",
      achLoading: "Loading achievements…",
      achNone: "No stats or private",
      achDone: (pct: number) => `${pct}% unlocked`,
      achZero: "No achievements yet",
    },
    game: {
      delistedShort: "Delisted",
      free: "Free",
      noReviews: "No Reviews",
      loading: "Loading",
      positivePct: (r: number) => `${r}% Positive`,
      private: "Private",
      underOneHour: "< 1 hr",
      hours: (h: number) => `${fmtNum(h, "en")} hrs`,
      neverPlayed: "Never played",
      today: "Today",
      daysAgo: (d: number) => `${d}d ago`,
      weeksAgo: (w: number) => `${w}w ago`,
      monthsAgo: (m: number) => `${m}mo ago`,
      yearsAgo: (y: number) => `${y}y ago`,
      genreSep: ", ",
    },
    actions: {
      syncTooSoon: (mins: number) => `Synced recently — try again in ${mins} min`,
      steamUnavailable: "Couldn't reach Steam — try again shortly",
      deleteConfirm: "This will delete your session, library, and achievement cache from this site. Next time you sign in, it will resync. Continue?",
      deleteFailed: "Delete failed — please try again",
      syncing: "Syncing…",
    },
  },
};

export type Dict = (typeof DICT)["zh"];
export const tr = (): Dict => DICT[locale()];

applyDocLocale(locale());
