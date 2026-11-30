import { api } from "../api.js";
import { categoryLabel } from "../journal/classify.js";
import { formatDateRu } from "../shared/format.js";
import { addDaysISO, samaraToday } from "../shared/time.js";
import { el, emptyState, errorLine, field, selectInput, showError, textInput, xpNote } from "./dom.js";
import { categoryOptions } from "./capture.js";

export async function renderJournal() {
  const page = el("div", { class: "page" });
  const params = new URLSearchParams(location.search);
  const view = params.get("view") === "categories" ? "categories" : "day";
  const day = params.get("day") || samaraToday();
  try {
    page.append(toolbar(view, day));
    if (view === "categories") page.append(await categoryBoard(params, day));
    else page.append(await dayBoard(day));
  } catch (error) {
    page.append(el("p", { class: "form-error", text: error.message }));
  }
  return page;
}

function toolbar(view, day) {
  return el(
    "div",
    {},
    el("p", { class: "eyebrow", text: "Дневник" }),
    el("h1", { text: "Заметки момента" }),
    el(
      "div",
      { class: "tabs", role: "tablist" },
      tabLink("/journal", "По дням", view === "day"),
      tabLink(`/journal?view=categories&day=${day}`, "По категориям", view === "categories"),
    ),
    el(
      "div",
      { class: "row-actions" },
      el("button", { class: "btn", type: "button", onClick: () => runAnalysis("day", day) }, "Разбор дня"),
      el("button", { class: "btn ghost", type: "button", onClick: () => runAnalysis("week", day) }, "Разбор недели"),
    ),
    el("div", { id: "journal-analysis" }),
  );
}

function tabLink(href, label, on) {
  return el("a", { class: `tab${on ? " is-on" : ""}`, href, "data-link": "true", role: "tab" }, label);
}

async function dayBoard(day) {
  const data = await api.get(`/api/journal?day=${day}`);
  const prev = addDaysISO(day, -1);
  const next = addDaysISO(day, 1);
  return el(
    "section",
    { class: "block" },
    el(
      "div",
      { class: "page-head" },
      el("h2", { text: formatDateRu(day) }),
      el(
        "div",
        { class: "month-nav" },
        el("a", { class: "btn ghost", href: `/journal?day=${prev}`, "data-link": "true" }, "←"),
        el("a", { class: "btn ghost", href: `/journal?day=${next}`, "data-link": "true" }, "→"),
      ),
    ),
    data.items.length ? el("ol", { class: "timeline" }, data.items.map(itemCard)) : emptyState("В этот день записей нет."),
  );
}

async function categoryBoard(params, day) {
  const range = params.get("range") === "month" ? "month" : "week";
  const category = params.get("category") || "";
  const data = await api.get(`/api/journal?view=categories&range=${range}&day=${day}${category ? `&category=${category}` : ""}`);
  const folders = [
    "positive_thought", "negative_belief", "valuable_action", "destructive_action",
    "procrastination", "emotion", "content", "insight", "workout", "income", "unsorted",
  ].map((id) => {
    const count = data.counts[id] || 0;
    const href = `/journal?view=categories&range=${range}&day=${day}&category=${id}`;
    return el(
      "a",
      { class: `folder${category === id ? " is-on" : ""}`, href, "data-link": "true" },
      el("span", { text: categoryLabel(id) }),
      el("strong", { text: String(count) }),
    );
  });
  return el(
    "section",
    { class: "block" },
    el(
      "div",
      { class: "tabs" },
      tabLink(`/journal?view=categories&range=week&day=${day}`, "Неделя", range === "week"),
      tabLink(`/journal?view=categories&range=month&day=${day}`, "Месяц", range === "month"),
    ),
    el("div", { class: "folders" }, folders),
    category ? (data.items.length ? el("div", { class: "rows" }, data.items.map(itemCard)) : emptyState("В этой папке пусто.")) : null,
  );
}

function itemCard(item) {
  const clock = String(item.recordedAt).slice(11, 19);
  const body = el("div", { class: "row-main" });
  body.append(
    el("p", { class: "row-title", text: item.text }),
    el("p", { class: "muted", text: `${clock} · ${item.label}${item.emotion ? ` · ${item.emotion}` : ""}${item.comment ? ` · ${item.comment}` : ""}` }),
  );
  if (item.linkedType) {
    body.append(el("p", { class: "muted", text: item.linkedType === "income" ? "Также записан в доходы" : "Также записана тренировка" }));
  }
  let editing = false;
  const editor = el("div");
  const edit = el("button", { class: "text-btn", type: "button" }, "Изменить");
  const remove = el("button", { class: "text-btn danger", type: "button" }, "Удалить");
  edit.addEventListener("click", () => {
    editing = !editing;
    editor.replaceChildren(editing ? editForm(item) : null);
  });
  remove.addEventListener("click", async () => {
    if (remove.dataset.armed !== "1") {
      remove.dataset.armed = "1";
      remove.textContent = "Точно удалить";
      return;
    }
    const result = await api.del(`/api/journal/items/${item.id}`);
    xpNote("Удалено", result.xpRemoved ? -result.xpRemoved : 0);
    document.dispatchEvent(new CustomEvent("data-changed"));
  });
  return el("article", { class: "row journal-item" }, body, editor, el("div", { class: "row-actions" }, edit, remove));
}

function editForm(item) {
  const text = textInput({ value: item.text });
  const comment = textInput({ value: item.comment || "" });
  const emotion = textInput({ value: item.emotion || "" });
  const category = selectInput({}, categoryOptions(), item.category);
  const error = errorLine();
  const form = el(
    "form",
    { class: "editor" },
    el("div", { class: "grid-form" }, field("Текст", text), field("Категория", category), field("Комментарий", comment), field("Эмоция", emotion)),
    error,
    el("button", { class: "btn", type: "submit" }, "Сохранить"),
  );
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    showError(error, "");
    try {
      const result = await api.patch(`/api/journal/items/${item.id}`, {
        text: text.value,
        comment: comment.value,
        emotion: emotion.value,
        category: category.value,
      });
      xpNote("Сохранено", result.xpDelta || 0);
      document.dispatchEvent(new CustomEvent("data-changed"));
    } catch (errorValue) {
      showError(error, errorValue.message);
    }
  });
  return form;
}

async function runAnalysis(scope, day) {
  const host = document.querySelector("#journal-analysis");
  if (!host) return;
  host.replaceChildren(el("p", { class: "muted", text: "Собираю разбор…" }));
  try {
    const result = await api.post("/api/journal/analysis", { scope, day });
    const refresh = el("button", { class: "text-btn", type: "button" }, "Обновить");
    refresh.addEventListener("click", async () => {
      host.replaceChildren(el("p", { class: "muted", text: "Обновляю…" }));
      const next = await api.post("/api/journal/analysis", { scope, day, refresh: true });
      host.replaceChildren(analysisCard(next));
    });
    host.replaceChildren(analysisCard(result));
    if (!result.empty) host.append(refresh);
  } catch (error) {
    host.replaceChildren(el("p", { class: "form-error", text: error.message }));
  }
}

function analysisCard(result) {
  return el(
    "article",
    { class: "analysis" },
    el("p", { class: "card-label", text: result.cached ? "Сохранённый разбор" : "Разбор" }),
    el("pre", { class: "analysis-text", text: result.summary }),
  );
}
