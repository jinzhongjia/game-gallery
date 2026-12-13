import { Show, createSignal, onCleanup, onMount, For } from "solid-js";
import type { Filter, Skin } from "../lib/game";
import { me, tick, games, pending, menuOpen, setMenuOpen, filter, skin, setSkin, gl, glState, setShareOpen } from "../store";
import { applyFilter, resync, logout, deleteMe } from "../actions";

function Avatar() {
  const [ok, setOk] = createSignal(false);
  const name = () => me()?.persona || "?";
  return (
    <button class="ava" id="ava" aria-label="账号菜单" aria-haspopup="true" onClick={() => setMenuOpen(!menuOpen())}>
      <Show when={me()?.avatar} fallback={name().slice(0, 1)}>
        {src => <><Show when={!ok()}>{name().slice(0, 1)}</Show><img alt="" src={src()} style={{ display: ok() ? "block" : "none" }} onLoad={() => setOk(true)} /></>}
      </Show>
    </button>
  );
}

export function TopBar() {
  const sub = () => {
    tick(); const n = games.length, pl = games.filter(g => (g.h ?? 0) > 0).length;
    return `${n.toLocaleString("zh-CN")} 款游戏 · 玩过 ${pl.toLocaleString("zh-CN")} 款` + (pending() ? ` · 正在补价格和评分，还差 ${pending()} 款` : "");
  };
  const close = (e: MouseEvent) => { if (menuOpen() && !(e.target as Element).closest("#menu, #ava")) setMenuOpen(false) };
  onMount(() => document.addEventListener("click", close)); onCleanup(() => document.removeEventListener("click", close));
  return (
    <header class="top">
      <div class="id">
        <Avatar />
        <Show when={menuOpen()}>
          <div class="menu" id="menu">
            <button id="mSync" onClick={() => void resync()}>重新同步游戏库</button>
            <button id="mLogout" onClick={() => void logout()}>退出登录</button>
            <button class="danger" id="mDelete" onClick={() => void deleteMe()}>删除我在本站的数据</button>
          </div>
        </Show>
        <div><h1 id="hTitle">{(me()?.persona || "我") + " 的收藏"}</h1><p id="sub">{sub()}</p></div>
      </div>
      <div class="acts">
        <label class="sel"><span hidden>筛选</span>
          <select id="filter" aria-label="筛选" value={filter()} onChange={e => applyFilter(e.currentTarget.value as Filter)}>
            <option value="all">全部</option><option value="played">玩过</option><option value="sealed">没玩过</option><option value="sale">打折中</option>
          </select>
        </label>
        <button class="icon" id="share" aria-label="生成分享图" onClick={() => setShareOpen(true)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5" /><path d="M5 12.5V19a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6.5" /></svg></button>
      </div>
    </header>
  );
}

const SKINS: [Skin, string][] = [["cart", "卡带"], ["disc", "光盘"], ["case", "光盘盒"]];
export function SkinTabs() {
  return (
    <Show when={glState() !== "off"}>
      <div class="tabs"><div class="seg" id="skin" role="group" aria-label="实体样式">
        <For each={SKINS}>{([v, label]) => <button data-v={v} aria-pressed={skin() === v} onClick={() => { setSkin(v); gl()?.setSkin(v) }}>{label}</button>}</For>
      </div></div>
    </Show>
  );
}
