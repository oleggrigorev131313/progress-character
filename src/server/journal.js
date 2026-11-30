import {
  analysisMessages,
  categoryLabel,
  classifyNote,
  parseAnalysis,
  xpForJournalCategory,
} from "../journal/classify.js";
import { xpForIncome, xpForWorkout } from "../shared/xp.js";
import { addDaysISO, isSamaraStamp, isValidISODate, samaraStamp, samaraToday, shiftMonth, stampDate, weekStartISO } from "../shared/time.js";
import { deepseekChat } from "./deepseek.js";
import { httpError, json, nowIso, readJson } from "./http.js";

const CATEGORY_OK = new Set([
  "positive_thought",
  "negative_belief",
  "valuable_action",
  "destructive_action",
  "procrastination",
  "emotion",
  "content",
  "insight",
  "workout",
  "income",
  "unsorted",
]);

export async function handleJournal(request, env, db) {
  const url = new URL(request.url);
  let path = url.pathname;
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  const method = request.method.toUpperCase();

  if (path === "/api/journal" && method === "GET") return json(await listJournal(db, url));
  if (path === "/api/journal" && method === "POST") return json(await createJournal(db, env, await readJson(request)), 201);
  if (path === "/api/journal/analysis" && method === "POST") return json(await analyzeJournal(db, env, await readJson(request)));

  const item = path.match(/^\/api\/journal\/items\/(\d+)$/);
  if (item && method === "PATCH") return json(await updateItem(db, Number(item[1]), await readJson(request)));
  if (item && method === "DELETE") return json(await deleteItem(db, Number(item[1])));
  return json({ error: "Не найдено" }, 404);
}

async function createJournal(db, env, body) {
  const text = String(body.text || "").replace(/\s+/g, " ").trim();
  if (!text) throw httpError(400, "Пустая заметка");
  if (text.length > 4000) throw httpError(400, "Слишком длинная заметка");
  const recordedAt = isSamaraStamp(body.recordedAt) ? body.recordedAt : samaraStamp();
  const createdAt = nowIso();
  const noteInsert = await db
    .prepare("INSERT INTO journal_notes (raw_text, recorded_at, created_at) VALUES (?, ?, ?)")
    .bind(text, recordedAt, createdAt)
    .run();
  const noteId = Number(noteInsert.meta?.last_row_id);

  const classified = await classifyNote(text, async (messages) =>
    deepseekChat(env, { ...messages, maxTokens: 500 }),
  );
  const saved = [];
  let xpGained = 0;
  for (const item of classified.items) {
    const linked = await linkExisting(db, item, recordedAt);
    const inserted = await db
      .prepare(
        `INSERT INTO journal_items (note_id, category, text, comment, emotion, recorded_at, linked_type, linked_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(noteId, item.category, item.text, item.comment, item.emotion, recordedAt, linked.type, linked.id)
      .run();
    const id = Number(inserted.meta?.last_row_id);
    const xp = linked.type ? linked.xp : await grantJournalXp(db, id, item.category, item.text);
    xpGained += xp;
    saved.push(presentItem({
      id,
      note_id: noteId,
      category: item.category,
      text: item.text,
      comment: item.comment,
      emotion: item.emotion,
      recorded_at: recordedAt,
      linked_type: linked.type,
      linked_id: linked.id,
    }));
  }
  return { noteId, recordedAt, fallback: classified.fallback, items: saved, xpGained };
}

async function linkExisting(db, item, recordedAt) {
  const date = stampDate(recordedAt);
  if (!isValidISODate(date)) return { type: null, id: null, xp: 0 };
  if (item.category === "income" && item.amount) {
    const inserted = await db
      .prepare("INSERT INTO income (amount, type, description, occurred_on, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind(item.amount, item.incomeType || "active", item.text, date, nowIso())
      .run();
    const id = Number(inserted.meta?.last_row_id);
    const xp = xpForIncome(item.amount);
    if (xp) {
      const reason = item.incomeType === "passive" ? `Пассивный доход ${item.amount} ₽` : `Доход ${item.amount} ₽`;
      await db
        .prepare("INSERT INTO xp_events (source_type, source_id, code, amount, reason, created_at) VALUES ('income', ?, 'income', ?, ?, ?)")
        .bind(id, xp, reason, nowIso())
        .run();
    }
    return { type: "income", id, xp };
  }
  if (item.category === "workout" && item.durationMin) {
    const inserted = await db
      .prepare("INSERT INTO workouts (type, duration_min, occurred_on, note, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind(item.workoutType || "Тренировка", item.durationMin, date, item.text, nowIso())
      .run();
    const id = Number(inserted.meta?.last_row_id);
    const xp = xpForWorkout(item.durationMin);
    if (xp) {
      await db
        .prepare("INSERT INTO xp_events (source_type, source_id, code, amount, reason, created_at) VALUES ('workout', ?, 'workout', ?, ?, ?)")
        .bind(id, xp, `Тренировка ${item.durationMin} мин`, nowIso())
        .run();
    }
    return { type: "workout", id, xp };
  }
  return { type: null, id: null, xp: 0 };
}

async function grantJournalXp(db, id, category, text) {
  const xp = xpForJournalCategory(category);
  if (!xp) return 0;
  await db
    .prepare("INSERT INTO xp_events (source_type, source_id, code, amount, reason, created_at) VALUES ('journal', ?, ?, ?, ?, ?)")
    .bind(id, `journal_${category}`, xp, `${categoryLabel(category)}: ${text.slice(0, 80)}`, nowIso())
    .run();
  return xp;
}

async function listJournal(db, url) {
  const view = url.searchParams.get("view") || "day";
  if (view === "categories") return categoriesView(db, url);
  const day = url.searchParams.get("day") || samaraToday();
  if (!isValidISODate(day)) throw httpError(400, "Некорректная дата");
  const next = addDaysISO(day, 1);
  const rows = await db
    .prepare("SELECT * FROM journal_items WHERE recorded_at >= ? AND recorded_at < ? ORDER BY recorded_at ASC, id ASC")
    .bind(day, next)
    .all();
  return { view: "day", day, items: rows.results.map(presentItem) };
}

async function categoriesView(db, url) {
  const range = url.searchParams.get("range") === "month" ? "month" : "week";
  const anchor = url.searchParams.get("day") || samaraToday();
  if (!isValidISODate(anchor)) throw httpError(400, "Некорректная дата");
  const { start, end } = periodBounds(range, anchor);
  const rows = await db
    .prepare(
      `SELECT category, COUNT(*) AS n FROM journal_items
       WHERE recorded_at >= ? AND recorded_at < ?
       GROUP BY category`,
    )
    .bind(start, end)
    .all();
  const counts = Object.fromEntries(rows.results.map((row) => [row.category, Number(row.n)]));
  const category = url.searchParams.get("category");
  let items = [];
  if (category) {
    if (!CATEGORY_OK.has(category)) throw httpError(400, "Неизвестная категория");
    const found = await db
      .prepare(
        `SELECT * FROM journal_items
         WHERE category = ? AND recorded_at >= ? AND recorded_at < ?
         ORDER BY recorded_at DESC, id DESC`,
      )
      .bind(category, start, end)
      .all();
    items = found.results.map(presentItem);
  }
  return { view: "categories", range, start, end, counts, items };
}

function periodBounds(range, anchor) {
  if (range === "month") {
    const month = anchor.slice(0, 7);
    return { start: `${month}-01`, end: `${shiftMonth(month, 1)}-01` };
  }
  const start = weekStartISO(anchor);
  return { start, end: addDaysISO(start, 7) };
}

async function updateItem(db, id, body) {
  const current = await db.prepare("SELECT * FROM journal_items WHERE id = ?").bind(id).first();
  if (!current) throw httpError(404, "Не найдено");
  const category = body.category == null ? current.category : String(body.category);
  if (!CATEGORY_OK.has(category)) throw httpError(400, "Неизвестная категория");
  const text = body.text == null ? current.text : String(body.text).replace(/\s+/g, " ").trim();
  const comment = body.comment == null ? current.comment : String(body.comment).replace(/\s+/g, " ").trim();
  const emotion = body.emotion == null ? current.emotion : String(body.emotion).replace(/\s+/g, " ").trim();
  if (!text || text.length > 1000 || comment.length > 280 || emotion.length > 80) throw httpError(400, "Проверьте текст");
  await db
    .prepare("UPDATE journal_items SET category = ?, text = ?, comment = ?, emotion = ? WHERE id = ?")
    .bind(category, text, comment, emotion, id)
    .run();
  await db.prepare("DELETE FROM xp_events WHERE source_type = 'journal' AND source_id = ?").bind(id).run();
  const xp = current.linked_type ? 0 : await grantJournalXp(db, id, category, text);
  const row = await db.prepare("SELECT * FROM journal_items WHERE id = ?").bind(id).first();
  return { item: presentItem(row), xpDelta: xp - (xpForJournalCategory(current.category) && !current.linked_type ? xpForJournalCategory(current.category) : 0) };
}

async function deleteItem(db, id) {
  const current = await db.prepare("SELECT id FROM journal_items WHERE id = ?").bind(id).first();
  if (!current) throw httpError(404, "Не найдено");
  const xpRow = await db
    .prepare("SELECT COALESCE(SUM(amount), 0) AS total FROM xp_events WHERE source_type = 'journal' AND source_id = ?")
    .bind(id)
    .first();
  await db.batch([
    db.prepare("DELETE FROM xp_events WHERE source_type = 'journal' AND source_id = ?").bind(id),
    db.prepare("DELETE FROM journal_items WHERE id = ?").bind(id),
  ]);
  return { ok: true, xpRemoved: Number(xpRow?.total || 0) };
}

async function analyzeJournal(db, env, body) {
  const scope = body.scope === "week" ? "week" : "day";
  const anchor = body.day || samaraToday();
  if (!isValidISODate(anchor)) throw httpError(400, "Некорректная дата");
  const periodKey = scope === "week" ? weekStartISO(anchor) : anchor;
  if (!body.refresh) {
    const cached = await db
      .prepare("SELECT summary, created_at FROM journal_analyses WHERE scope = ? AND period_key = ?")
      .bind(scope, periodKey)
      .first();
    if (cached) return { scope, periodKey, summary: cached.summary, cached: true };
  }
  const { start, end } = scope === "week" ? { start: periodKey, end: addDaysISO(periodKey, 7) } : { start: anchor, end: addDaysISO(anchor, 1) };
  const rows = await db
    .prepare("SELECT recorded_at, category, text, comment, emotion FROM journal_items WHERE recorded_at >= ? AND recorded_at < ? ORDER BY recorded_at ASC")
    .bind(start, end)
    .all();
  if (!rows.results.length) {
    return { scope, periodKey, summary: "За этот период записей нет.", cached: false, empty: true };
  }
  const notes = rows.results
    .map((row) => `${row.recorded_at.slice(11, 16)} [${categoryLabel(row.category)}] ${row.text}${row.emotion ? ` (${row.emotion})` : ""}${row.comment ? ` — ${row.comment}` : ""}`)
    .join("\n")
    .slice(0, 8000);
  const label = scope === "week" ? `Неделя с ${periodKey}` : `День ${anchor}`;
  let summary;
  try {
    const content = await deepseekChat(env, { ...analysisMessages(label, notes), maxTokens: 700 });
    summary = parseAnalysis(content);
  } catch (error) {
    console.error(JSON.stringify({ level: "error", message: "journal analysis failed", code: error.code || "error" }));
    throw httpError(502, "Разбор сейчас недоступен");
  }
  const createdAt = nowIso();
  await db
    .prepare(
      `INSERT INTO journal_analyses (scope, period_key, summary, created_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(scope, period_key) DO UPDATE SET summary = excluded.summary, created_at = excluded.created_at`,
    )
    .bind(scope, periodKey, summary, createdAt)
    .run();
  return { scope, periodKey, summary, cached: false };
}

function presentItem(row) {
  return {
    id: row.id,
    noteId: row.note_id,
    category: row.category,
    label: categoryLabel(row.category),
    text: row.text,
    comment: row.comment,
    emotion: row.emotion,
    recordedAt: row.recorded_at,
    linkedType: row.linked_type,
    linkedId: row.linked_id,
  };
}
