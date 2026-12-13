import { Show } from "solid-js";
import { bootMsg, loginErr } from "../store";
import { logout, privRetry } from "../actions";

export function Boot() {
  return <section class="gate" id="boot"><div class="box"><div class="spin" aria-hidden="true" /><p id="bootMsg" aria-live="polite">{bootMsg()}</p></div></section>;
}

export function Login() {
  return (
    <section class="gate" id="login"><div class="box">
      <h1>把你的 Steam 游戏库摆成一面实体陈列墙</h1>
      <p>每款游戏是一盒卡带、一张光盘或一个光盘盒，带着价格、评测和你的游玩时长。可以横排、围成一圈，或者像多米诺一样一片片翻。</p>
      <Show when={loginErr()}><p class="err" id="loginErr">登录没有完成，再试一次。</p></Show>
      <a class="btn" href="/auth/login"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-9.96 9.1l5.36 2.2a2.8 2.8 0 0 1 1.6-.5h.16l2.38-3.46v-.05a3.77 3.77 0 1 1 3.77 3.78h-.09l-3.4 2.43v.13a2.83 2.83 0 0 1-5.6.55L2.4 14.6A10 10 0 1 0 12 2Zm-4.7 15.2-1.23-.5a2.12 2.12 0 1 0 1.13-2.9l1.27.53a1.56 1.56 0 1 1-1.17 2.87Zm9.46-7.6a2.51 2.51 0 1 0-2.51 2.51 2.51 2.51 0 0 0 2.51-2.51Zm-4.4 0a1.89 1.89 0 1 1 1.89 1.89 1.89 1.89 0 0 1-1.9-1.89Z" /></svg>用 Steam 登录</a>
      <p class="sub">登录在 Steam 官网完成，本站拿不到你的密码，只拿到你的 Steam ID。本站与 Valve 和 Steam 无关。</p>
    </div></section>
  );
}

export function Private() {
  return (
    <section class="gate" id="priv"><div class="box">
      <h1>你的游戏库还不公开</h1>
      <p>Steam 只在“游戏详情”设为公开时才给出游戏库。改一下再回来：</p>
      <ol><li>在 Steam 里打开你的个人资料，点“编辑个人资料”</li><li>进入“隐私设置”</li><li>把“我的个人资料”和“游戏详情”都设为“公开”</li></ol>
      <div class="row"><button class="btn" id="pSync" onClick={() => void privRetry()}>我改好了，重新读取</button><button class="btn ghost" id="pLogout" onClick={() => void logout()}>退出登录</button></div>
      <p class="sub">改完后 Steam 有时要过几分钟才生效。</p>
    </div></section>
  );
}
