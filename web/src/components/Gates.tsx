import { Show } from "solid-js";
import { bootMsg, loginErr } from "../store";
import { logout, privRetry, switchLocale } from "../actions";
import { locale, tr } from "../lib/i18n";

function GateLang() {
  return (
    <button class="lang-btn gate-lang" aria-label={tr().top.langAria} onClick={() => switchLocale(locale() === "zh" ? "en" : "zh")}>
      {tr().top.langButton}
    </button>
  );
}

export function Boot() {
  return <section class="gate" id="boot"><div class="box"><div class="spin" aria-hidden="true" /><p id="bootMsg" aria-live="polite">{bootMsg()}</p></div></section>;
}

export function Login() {
  return (
    <section class="gate" id="login">
      <GateLang />
      <div class="box">
        <h1>{tr().login.title}</h1>
        <p>{tr().login.desc}</p>
        <Show when={loginErr()}><p class="err" id="loginErr">{tr().login.error}</p></Show>
        <a class="btn" href="/auth/login"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-9.96 9.1l5.36 2.2a2.8 2.8 0 0 1 1.6-.5h.16l2.38-3.46v-.05a3.77 3.77 0 1 1 3.77 3.78h-.09l-3.4 2.43v.13a2.83 2.83 0 0 1-5.6.55L2.4 14.6A10 10 0 1 0 12 2Zm-4.7 15.2-1.23-.5a2.12 2.12 0 1 0 1.13-2.9l1.27.53a1.56 1.56 0 1 1-1.17 2.87Zm9.46-7.6a2.51 2.51 0 1 0-2.51 2.51 2.51 2.51 0 0 0 2.51-2.51Zm-4.4 0a1.89 1.89 0 1 1 1.89 1.89 1.89 1.89 0 0 1-1.9-1.89Z" /></svg>{tr().login.cta}</a>
        <p class="sub">{tr().login.sub}</p>
      </div>
    </section>
  );
}

export function Private() {
  return (
    <section class="gate" id="priv">
      <GateLang />
      <div class="box">
        <h1>{tr().priv.title}</h1>
        <p>{tr().priv.desc}</p>
        <ol><li>{tr().priv.step1}</li><li>{tr().priv.step2}</li><li>{tr().priv.step3}</li></ol>
        <div class="row"><button class="btn" id="pSync" onClick={() => void privRetry()}>{tr().priv.retry}</button><button class="btn ghost" id="pLogout" onClick={() => void logout()}>{tr().priv.logout}</button></div>
        <p class="sub">{tr().priv.sub}</p>
      </div>
    </section>
  );
}
