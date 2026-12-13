import { For, Show, createEffect } from "solid-js";
import { tier, ago, hoursTxt, priceTxt, money, storeUrl } from "../lib/game";
import { caseCover } from "../gallery/art";
import * as st from "../store";

let lastFocus: Element | null = null;
export function closeDetail() {
  if (st.detailGi() < 0) return; st.setDetailGi(-1);
  const el = lastFocus as HTMLElement | null; if (el && el.focus) el.focus();
}

export function Detail() {
  let page!: HTMLElement, back!: HTMLButtonElement;
  const g = () => { st.tick(); const i = st.detailGi(); return i >= 0 ? st.games[i] ?? null : null };
  const on = () => st.detailGi() >= 0;
  createEffect((was: boolean) => {
    const now = on();
    if (now && !was) { lastFocus = document.activeElement; page.scrollTop = 0; back.focus() }
    return now;
  }, false);
  const hero = () => { const x = g(); if (!x) return ""; return x.imC ? x.imC.src : caseCover(x).toDataURL("image/png") };
  const t = () => tier(g()!);
  const ach = () => {
    const a = g()?.ach;
    if (!a) return { n: "…", w: 0, txt: "正在读取成就" };
    if (a.err || !a.has_stats) return { n: "—", w: 0, txt: a.err ? "成就暂时读不到" : "这款游戏没有成就，或你的游戏详情不公开" };
    const pc = a.total ? Math.round(a.unlocked / a.total * 100) : 0;
    return { n: `${a.unlocked} / ${a.total}`, w: pc, txt: a.unlocked ? `完成了 ${pc}%` : "还没有解锁成就" };
  };
  return (
    <section class="page" id="detail" classList={{ on: on() }} aria-label="游戏详情" aria-hidden={on() ? "false" : "true"} ref={page}>
      <div class="dw">
        <div class="dtop"><button class="back" id="dBack" ref={back} onClick={closeDetail}>‹ 返回</button></div>
        <Show when={g()}>{gg => (<>
          <div class="hero">
            <img id="dImg" alt={gg().n + " 的封面"} src={hero()} />
            <div>
              <p class="eyebrow" id="dEyebrow">{[gg().gs.replace(/、/g, " / "), gg().y ? gg().y + " 年" : ""].filter(Boolean).join(" · ")}</p>
              <h2 id="dName">{gg().n}</h2>
              <p class="dev" id="dDev">{!gg().dev ? "" : !gg().pub || gg().dev === gg().pub ? gg().dev : `${gg().dev} 开发 · ${gg().pub} 发行`}</p>
            </div>
          </div>
          <div class="sec"><h3 id="dPriceH">{"商店价格 · " + (st.cc() === "cn" ? "国区" : st.cc().toUpperCase() + " 区")}</h3>
            <div class="prow">
              <div id="dPrice">
                {gg().p === null ? <span class="now">{gg().delisted ? "已下架或本区不可见" : gg().loaded ? "没有标价" : "读取中"}</span>
                  : gg().p === 0 ? <span class="now">免费开玩</span>
                  : <><span class="now">{priceTxt(gg())}</span><Show when={gg().d}><s class="was">{money(gg().o ?? 0, gg().pc)}</s><span class="off">-{gg().d}%</span></Show></>}
              </div>
              <button class="btn" id="dSteam" onClick={() => window.open(storeUrl(gg()), "_blank", "noopener")}>在 Steam 商店查看 ↗</button>
            </div>
          </div>
          <div class="sec"><h3>用户评测</h3>
            <div class="rv"><b id="dTier" class={t()[1]}>{t()[0]}</b><span id="dRevTxt">{gg().r === null ? "" : `${gg().r}% 好评 · 共 ${gg().rev.toLocaleString("zh-CN")} 篇，好评 ${Math.round(gg().rev * gg().r! / 100).toLocaleString("zh-CN")} 篇`}</span></div>
            <div class="meter" aria-hidden="true"><i id="dRevBar" style={{ width: gg().r === null ? "0" : gg().r + "%" }} /></div>
            <p class="mc" id="dMc">{gg().m ? <><b style={{ background: gg().m! >= 75 ? "#7ad7a2" : gg().m! >= 50 ? "#e8c46e" : "#ff8a7a" }}>{gg().m}</b>Metacritic 媒体评分</> : gg().mp ? "Metacritic 评分还在获取" : "这款游戏没有 Metacritic 评分"}</p>
          </div>
          <div class="sec"><h3>你的记录</h3>
            <div class="g4">
              <div><span>总游玩时长</span><b id="dH">{hoursTxt(gg())}</b></div>
              <div><span>最近两周</span><b id="dH2">{gg().two ? gg().two + " 小时" : "0"}</b></div>
              <div><span>最近游玩</span><b id="dLast">{gg().last === null && gg().h ? "未知" : ago(gg().last)}</b></div>
              <div><span>成就</span><b id="dAch">{ach().n}</b></div>
            </div>
            <div class="ach"><div class="meter" aria-hidden="true"><i id="dAchBar" style={{ width: ach().w + "%" }} /></div><span id="dAchTxt">{ach().txt}</span></div>
          </div>
          <div class="sec"><h3>简介</h3><p class="desc" id="dDesc">{gg().desc || (gg().loaded ? "商店里没有简介" : "正在从商店读取…")}</p></div>
          <div class="sec"><h3>资料</h3><dl class="info" id="dInfo">
            <For each={([["开发商", gg().dev], ["发行商", gg().pub], ["发行", gg().y ? gg().y + " 年" : ""], ["类型", gg().gs], ["AppID", String(gg().id)]] as [string, string][]).filter(r => r[1])}>
              {([a, b]) => <><dt>{a}</dt><dd>{b}</dd></>}
            </For>
          </dl></div>
        </>)}</Show>
        <details class="sec src"><summary>这些数据从哪来</summary>
          <ul>
            <li>封面、简介、开发商、发行商、类型、发行日期、价格和折扣、Metacritic：Steam 商店，全站共用缓存，价格每天更新。</li>
            <li>评测等级、好评率、评测数：Steam 用户评测汇总，每周更新。</li>
            <li>总时长、最近两周、最近游玩：你同步游戏库时从 Steam 读取。</li>
            <li>成就进度：打开详情页时才去读，要求游戏详情公开，缓存 6 小时。</li>
            <li>头像和昵称：登录时从 Steam 读取。</li>
          </ul>
        </details>
        <p class="foot">本站与 Valve 和 Steam 无关。</p>
      </div>
    </section>
  );
}
