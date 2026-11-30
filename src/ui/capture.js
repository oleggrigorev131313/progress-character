import { api } from "../api.js";
import { samaraStamp } from "../shared/time.js";
import { categoryLabel } from "../journal/classify.js";
import { el, xpNote } from "./dom.js";
import { icon } from "./icons.js";

export function renderCapture({ autoStart = false } = {}) {
  const live = el("p", { class: "capture-live", text: "Нажмите, чтобы говорить" });
  const status = el("p", { class: "muted capture-status", text: "" });
  const transcript = el("div", { class: "capture-transcript", "aria-live": "polite" }, live, status);
  const button = el("button", { class: "capture-mic", type: "button", "aria-label": "Записать заметку" }, icon("mic"));
  const dock = el("div", { class: "capture-dock" }, button);
  const root = el("div", { class: "capture" }, transcript, dock);
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recognition = null;
  let listening = false;
  let committed = "";
  let recordedAt = "";
  let wantListen = false;

  function scrollTranscript() {
    requestAnimationFrame(() => {
      transcript.scrollTop = transcript.scrollHeight;
    });
  }

  function paint(text) {
    live.textContent = text || (listening ? "Слушаю…" : "Нажмите и скажите, что произошло");
    root.classList.toggle("is-recording", listening);
    button.classList.toggle("is-live", listening);
    button.setAttribute("aria-pressed", listening ? "true" : "false");
    button.setAttribute("aria-label", listening ? "Остановить запись" : "Записать заметку");
    scrollTranscript();
  }

  async function save(text) {
    const note = text.trim();
    if (!note) {
      status.textContent = "Пустая запись, ничего не сохранил.";
      return;
    }
    status.textContent = "Сохраняю и разбираю…";
    button.disabled = true;
    try {
      const result = await api.post("/api/journal", { text: note, recordedAt });
      const lines = result.items.map((item) => `${item.label}: ${item.text}`).join(" · ");
      xpNote(result.fallback ? "Заметка сохранена без разбора" : "Заметка разобрана", result.xpGained || 0);
      status.textContent = lines;
      live.textContent = note;
      scrollTranscript();
      document.dispatchEvent(new CustomEvent("data-changed"));
    } catch (error) {
      status.textContent = error.message;
      scrollTranscript();
    } finally {
      button.disabled = false;
    }
  }

  function ensure() {
    if (!Speech) return null;
    if (recognition) return recognition;
    recognition = new Speech();
    recognition.lang = "ru-RU";
    recognition.interimResults = true;
    recognition.continuous = true;
    recognition.onresult = (event) => {
      let finals = "";
      let interim = "";
      for (let i = 0; i < event.results.length; i++) {
        const piece = event.results[i][0].transcript;
        if (event.results[i].isFinal) finals += `${piece} `;
        else interim += piece;
      }
      paint(`${committed}${finals}${interim}`.replace(/\s+/g, " ").trim());
    };
    recognition.onerror = (event) => {
      if (event.error === "not-allowed") {
        wantListen = false;
        listening = false;
        paint("");
        status.textContent = "Нет доступа к микрофону.";
      }
    };
    recognition.onend = () => {
      const current = live.textContent.trim();
      if (current && current !== "Слушаю…" && current !== "Нажмите и скажите, что произошло") {
        committed = `${current} `;
      }
      if (wantListen) {
        window.setTimeout(() => {
          if (!wantListen) return;
          try { recognition.start(); } catch { /* ещё занят */ }
        }, 150);
        return;
      }
      listening = false;
      paint(committed.trim());
      if (root.dataset.discard === "1") return;
      if (committed.trim()) save(committed);
    };
    return recognition;
  }

  function start() {
    recordedAt = samaraStamp();
    committed = "";
    status.textContent = "";
    if (!ensure()) {
      showTyped();
      return;
    }
    wantListen = true;
    listening = true;
    paint("");
    try {
      recognition.start();
    } catch {
      wantListen = false;
      listening = false;
      paint("");
      status.textContent = "Нажмите кнопку ещё раз, чтобы начать.";
    }
  }

  function stop({ save = true } = {}) {
    root.dataset.discard = save ? "" : "1";
    wantListen = false;
    listening = false;
    try { recognition?.stop(); } catch { /* уже остановлен */ }
  }

  function showTyped() {
    const input = el("textarea", { class: "capture-text", rows: "4", placeholder: "Коротко, что сейчас произошло" });
    const saveButton = el("button", { class: "btn", type: "button" }, "Сохранить");
    saveButton.addEventListener("click", () => {
      recordedAt = recordedAt || samaraStamp();
      save(input.value);
    });
    transcript.append(input);
    dock.append(saveButton);
    scrollTranscript();
  }

  button.addEventListener("click", () => {
    if (listening || wantListen) stop();
    else start();
  });

  root.stopCapture = () => stop({ save: false });
  if (autoStart) start();
  return root;
}

export function categoryOptions() {
  return [
    ["positive_thought", categoryLabel("positive_thought")],
    ["negative_belief", categoryLabel("negative_belief")],
    ["valuable_action", categoryLabel("valuable_action")],
    ["destructive_action", categoryLabel("destructive_action")],
    ["procrastination", categoryLabel("procrastination")],
    ["emotion", categoryLabel("emotion")],
    ["content", categoryLabel("content")],
    ["insight", categoryLabel("insight")],
    ["workout", categoryLabel("workout")],
    ["income", categoryLabel("income")],
    ["unsorted", categoryLabel("unsorted")],
  ];
}
