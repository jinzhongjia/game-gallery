export type Locale = "zh" | "en";

export interface LocaleConfig {
  locale: Locale;
  steamLang: string;
  cc: string;
}

export const LOCALES: Record<Locale, LocaleConfig> = {
  zh: { locale: "zh", steamLang: "schinese", cc: "cn" },
  en: { locale: "en", steamLang: "english", cc: "us" },
};

export const ALL_LOCALES: Locale[] = ["zh", "en"];

/** 解析语言参数（支持 zh / zh-CN / schinese / en / en-US / english），不认识返回 null */
export function parseLocale(raw: string | null | undefined): Locale | null {
  if (!raw) return null;
  const s = raw.trim().toLowerCase();
  if (!s) return null;
  if (s === "zh" || s.startsWith("zh-") || s.startsWith("zh_") || s === "schinese" || s === "tchinese") return "zh";
  if (s === "en" || s.startsWith("en-") || s.startsWith("en_") || s === "english") return "en";
  return null;
}

/** 从 Accept-Language 请求头挑最靠前的支持语言 */
export function localeFromAcceptLanguage(header: string | null | undefined): Locale | null {
  if (!header) return null;
  for (const part of header.split(",")) {
    const tag = part.split(";")[0]?.trim();
    const loc = parseLocale(tag);
    if (loc) return loc;
  }
  return null;
}

/**
 * 决定本次请求用的语言和商店地区。
 * 优先级：URL 参数 ?lang= > Accept-Language > 环境变量默认（STORE_LANG / DEFAULT_CC）
 */
export function resolveLocale(
  req: Request,
  url: URL,
  env: { DEFAULT_CC: string; STORE_LANG: string },
): LocaleConfig {
  const fromQuery = parseLocale(url.searchParams.get("lang"));
  if (fromQuery) return LOCALES[fromQuery];
  const fromHeader = localeFromAcceptLanguage(req.headers.get("accept-language"));
  if (fromHeader) return LOCALES[fromHeader];
  const def = parseLocale(env.STORE_LANG) ?? "zh";
  return {
    locale: def,
    steamLang: env.STORE_LANG || LOCALES[def].steamLang,
    cc: env.DEFAULT_CC || LOCALES[def].cc,
  };
}

/** 拼接多个类型/标签名时的分隔符 */
export function joinGenres(list: string[] | null, steamLang: string): string | null {
  if (!list || list.length === 0) return null;
  return list.join(steamLang === "schinese" ? "、" : ", ");
}
