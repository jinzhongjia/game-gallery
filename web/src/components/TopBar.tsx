import { Show, createSignal, onCleanup, onMount, For } from "solid-js";
import type { Filter, Skin } from "../lib/game";
import { locale, tr } from "../lib/i18n";
import { me, tick, games, pending, menuOpen, setMenuOpen, filter, skin, setSkin, gl, glState, setShareOpen } from "../store";
import { applyFilter, resync, logout, deleteMe, switchLocale } from "../actions";

function Avatar() {
  const [ok, setOk] = createSignal(false);
  const name = () => me()?.persona || "?";
  return (
    <button class="ava" id="ava" aria-label={tr().top.accountMenu} aria-haspopup="true" onClick={() => setMenuOpen(!menuOpen())}>
      <Show when={me()?.avatar} fallback={name().slice(0, 1)}>
        {src => <><Show when={!ok()}>{name().slice(0, 1)}</Show><img alt="" src={src()} style={{ display: ok() ? "block" : "none" }} onLoad={() => setOk(true)} /></>}
      </Show>
    </button>
  );
}

export function TopBar() {
  const sub = () => {
    tick(); const n = games.length, pl = games.filter(g => (g.h ?? 0) > 0).length;
    return tr().top.sub(n, pl, pending());
  };
  const close = (e: MouseEvent) => { if (menuOpen() && !(e.target as Element).closest("#menu, #ava")) setMenuOpen(false) };
  onMount(() => document.addEventListener("click", close)); onCleanup(() => document.removeEventListener("click", close));
  return (
    <header class="top">
      <div class="id">
        <Avatar />
        <Show when={menuOpen()}>
          <div class="menu" id="menu">
            <button id="mSync" onClick={() => void resync()}>{tr().top.resync}</button>
            <button id="mLogout" onClick={() => void logout()}>{tr().top.logout}</button>
            <button class="danger" id="mDelete" onClick={() => void deleteMe()}>{tr().top.deleteData}</button>
          </div>
        </Show>
        <div><h1 id="hTitle">{tr().top.collection(me()?.persona)}</h1><p id="sub">{sub()}</p></div>
      </div>
      <div class="acts">
        <label class="sel"><span hidden>{tr().top.filterLabel}</span>
          <select id="filter" aria-label={tr().top.filterLabel} value={filter()} onChange={e => applyFilter(e.currentTarget.value as Filter)}>
            <option value="all">{tr().top.filterAll}</option>
            <option value="played">{tr().top.filterPlayed}</option>
            <option value="sealed">{tr().top.filterSealed}</option>
            <option value="sale">{tr().top.filterSale}</option>
          </select>
        </label>
        <button class="lang-btn" id="lang" aria-label={tr().top.langAria} onClick={() => switchLocale(locale() === "zh" ? "en" : "zh")}>
          {tr().top.langButton}
        </button>
        <button class="icon" id="share" aria-label={tr().top.shareAria} onClick={() => setShareOpen(true)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5" /><path d="M5 12.5V19a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6.5" /></svg></button>
      </div>
    </header>
  );
}

const SKIN_KEYS: [Skin, "skinCart" | "skinDisc" | "skinCase"][] = [["cart", "skinCart"], ["disc", "skinDisc"], ["case", "skinCase"]];
export function SkinTabs() {
  return (
    <Show when={glState() !== "off"}>
      <div class="tabs"><div class="seg" id="skin" role="group" aria-label={tr().top.skinGroup}>
        <For each={SKIN_KEYS}>{([v, key]) => <button data-v={v} aria-pressed={skin() === v} onClick={() => { setSkin(v); gl()?.setSkin(v) }}>{tr().top[key]}</button>}</For>
      </div></div>
    </Show>
  );
}
