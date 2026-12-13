import { render } from "solid-js/web";
import { App } from "./App";
import * as st from "./store";
import "./styles.css";

render(() => <App />, document.getElementById("root")!);
/* 给自动化测试用：只读地看看状态 */
(window as unknown as { __gg: unknown }).__gg = { st, debug: () => st.gl()?.debug() };
