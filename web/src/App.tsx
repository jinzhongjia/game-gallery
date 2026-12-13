import { Match, Switch, createEffect, onCleanup, onMount } from "solid-js";
import { Boot, Login, Private } from "./components/Gates";
import { TopBar, SkinTabs } from "./components/TopBar";
import { Stage } from "./components/Stage";
import { Caption } from "./components/Caption";
import { Detail, closeDetail } from "./components/Detail";
import { ShareSheet } from "./components/ShareSheet";
import { setGlow } from "./gallery/images";
import { boot } from "./actions";
import * as st from "./store";

export function App() {
  createEffect(() => setGlow(st.curGame()));
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    if (st.shareOpen()) st.setShareOpen(false);
    else if (st.detailGi() >= 0) closeDetail();
    else st.gl()?.exitInspect();
  };
  onMount(() => { document.addEventListener("keydown", onKey); void boot() });
  onCleanup(() => document.removeEventListener("keydown", onKey));
  return (
    <>
      <Switch>
        <Match when={st.screen() === "boot"}><Boot /></Match>
        <Match when={st.screen() === "login"}><Login /></Match>
        <Match when={st.screen() === "priv"}><Private /></Match>
        <Match when={st.screen() === "app"}>
          <div class="app" id="app">
            <TopBar />
            <SkinTabs />
            <Stage />
            <Caption />
            <p class="foot">游戏数据、价格和评测来自 Steam，价格按本站设置的地区显示，每天更新。本站与 Valve 和 Steam 无关。</p>
          </div>
        </Match>
      </Switch>
      <Detail />
      <ShareSheet />
      <div class="toast" id="toast" role="status" classList={{ on: st.toastMsg().on }}>{st.toastMsg().text}</div>
    </>
  );
}
