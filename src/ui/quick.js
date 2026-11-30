import { el } from "./dom.js";
import { renderCapture } from "./capture.js";

export async function renderQuick() {
  return el(
    "div",
    { class: "page quick-page" },
    el("p", { class: "eyebrow", text: "Быстрая заметка" }),
    el("h1", { text: "Что сейчас?" }),
    el("p", { class: "lede", text: "Короткая запись с этого момента. Нажмите кнопку ещё раз, когда закончите." }),
    renderCapture({ autoStart: true }),
    el("a", { class: "more", href: "/journal", "data-link": "true" }, "Открыть дневник →"),
  );
}
