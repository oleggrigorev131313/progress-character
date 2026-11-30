import { XP } from "../shared/xp.js";

export const CATEGORIES = [
  { id: "positive_thought", label: "Позитивная мысль" },
  { id: "negative_belief", label: "Негативное убеждение" },
  { id: "valuable_action", label: "Ценное действие" },
  { id: "destructive_action", label: "Деструктивное действие" },
  { id: "procrastination", label: "Прокрастинация" },
  { id: "emotion", label: "Эмоция" },
  { id: "content", label: "Контент" },
  { id: "insight", label: "Инсайт" },
  { id: "workout", label: "Тренировка" },
  { id: "income", label: "Доход" },
  { id: "unsorted", label: "Без категории" },
];

const CATEGORY_IDS = new Set(CATEGORIES.map((item) => item.id));

const ALIASES = {
  positive_thought: "positive_thought",
  positive: "positive_thought",
  "позитивная мысль": "positive_thought",
  "позитивная": "positive_thought",
  negative_belief: "negative_belief",
  negative: "negative_belief",
  "негативное убеждение": "negative_belief",
  "негативная мысль": "negative_belief",
  valuable_action: "valuable_action",
  valuable: "valuable_action",
  "ценное действие": "valuable_action",
  destructive_action: "destructive_action",
  destructive: "destructive_action",
  "деструктивное действие": "destructive_action",
  procrastination: "procrastination",
  "прокрастинация": "procrastination",
  emotion: "emotion",
  "эмоция": "emotion",
  content: "content",
  "контент": "content",
  insight: "insight",
  idea: "insight",
  "инсайт": "insight",
  "идея": "insight",
  workout: "workout",
  "тренировка": "workout",
  income: "income",
  "доход": "income",
  unsorted: "unsorted",
  "без категории": "unsorted",
};

const JOURNAL_XP = {
  valuable_action: XP.journalValuable,
  positive_thought: XP.journalPositive,
  insight: XP.journalInsight,
};

export function categoryLabel(id) {
  return CATEGORIES.find((item) => item.id === id)?.label || "Без категории";
}

export function xpForJournalCategory(category) {
  return JOURNAL_XP[category] || 0;
}

export function fallbackItem(sourceText, comment = "Сервис классификации недоступен") {
  return {
    category: "unsorted",
    text: clip(sourceText, 1000),
    comment: clip(comment, 280),
    emotion: "",
    amount: null,
    incomeType: null,
    workoutType: null,
    durationMin: null,
  };
}

export function classifierMessages(text) {
  return {
    system: [
      "Ты классификатор коротких дневниковых заметок на русском.",
      "Одна заметка может содержать несколько разных фактов — верни отдельный item на каждый.",
      "Категории строго из списка: positive_thought, negative_belief, valuable_action, destructive_action, procrastination, emotion, content, insight, workout, income.",
      "emotion — назови эмоцию в поле emotion.",
      "content — просмотренное или прочитанное.",
      "workout — если это тренировка: workoutType и durationMin в минутах.",
      "income — если названа сумма дохода: amount в рублях целым числом, incomeType active или passive.",
      "comment — одна короткая фраза, без морали и без советов.",
      "Ответь только JSON: {\"items\":[{\"category\":\"\",\"text\":\"\",\"comment\":\"\",\"emotion\":\"\",\"amount\":null,\"incomeType\":null,\"workoutType\":null,\"durationMin\":null}]}",
    ].join(" "),
    user: text,
  };
}

export function analysisMessages(scopeLabel, notes) {
  return {
    system: [
      "Ты разбираешь личный дневник на русском, коротко и конкретно.",
      "Найди повторяющиеся паттерны, негативные убеждения, в какое время суток всплывает прокрастинация.",
      "Дай ровно 3 практические рекомендации на ближайшие дни.",
      "Не выдумывай фактов, которых нет в записях.",
      "Ответь только JSON: {\"patterns\":\"\",\"beliefs\":\"\",\"procrastination\":\"\",\"recommendations\":[\"\",\"\",\"\"]}",
    ].join(" "),
    user: `${scopeLabel}\n\n${notes}`,
  };
}

export function parseClassification(content, sourceText) {
  try {
    const data = JSON.parse(stripFences(content));
    const list = Array.isArray(data) ? data : data?.items || data?.entries || [];
    if (!Array.isArray(list)) return [fallbackItem(sourceText, "Не удалось разобрать ответ")];
    const items = list.map((item) => normalizeItem(item)).filter(Boolean);
    if (!items.length) return [fallbackItem(sourceText, "Пустой ответ")];
    return items;
  } catch {
    return [fallbackItem(sourceText, "Не удалось разобрать ответ")];
  }
}

export function parseAnalysis(content) {
  const raw = String(content || "").trim();
  if (!raw) throw new Error("empty");
  try {
    const data = JSON.parse(stripFences(raw));
    const recommendations = asList(data.recommendations).slice(0, 3);
    const parts = [
      data.patterns ? `Паттерны: ${clip(data.patterns, 500)}` : "",
      data.beliefs ? `Негативные убеждения: ${clip(data.beliefs, 500)}` : "",
      data.procrastination ? `Прокрастинация: ${clip(data.procrastination, 500)}` : "",
      recommendations.length ? `Рекомендации:\n${recommendations.map((line, index) => `${index + 1}. ${line}`).join("\n")}` : "",
    ].filter(Boolean);
    if (!parts.length) throw new Error("empty");
    return parts.join("\n\n");
  } catch (error) {
    if (error.message === "empty") throw error;
    return clip(raw, 4000);
  }
}

export async function classifyNote(text, callModel) {
  const source = String(text || "").trim();
  if (!source) return { items: [fallbackItem("", "Пустая заметка")], fallback: true };
  try {
    const raw = await callModel(classifierMessages(source));
    const items = parseClassification(raw, source);
    const fallback = items.length === 1 && items[0].category === "unsorted" && /не удалось|пустой/i.test(items[0].comment);
    return { items, fallback };
  } catch {
    return { items: [fallbackItem(source, "Сервис классификации недоступен")], fallback: true };
  }
}

function normalizeItem(item) {
  if (!item || typeof item !== "object") return null;
  const category = canonicalize(item.category);
  const text = clip(item.text || item.note || "", 1000);
  if (!text) return null;
  const amount = positiveInt(item.amount);
  const durationMin = positiveInt(item.durationMin ?? item.duration_min);
  const incomeType = item.incomeType === "passive" || item.income_type === "passive" ? "passive" : item.incomeType === "active" || item.income_type === "active" ? "active" : null;
  return {
    category,
    text,
    comment: clip(item.comment || "", 280),
    emotion: clip(item.emotion || "", 80),
    amount: category === "income" ? amount : null,
    incomeType: category === "income" ? incomeType || "active" : null,
    workoutType: category === "workout" ? clip(item.workoutType || item.workout_type || "Тренировка", 80) : null,
    durationMin: category === "workout" && durationMin && durationMin <= 1440 ? durationMin : null,
  };
}

function canonicalize(value) {
  const key = String(value || "").trim().toLowerCase();
  if (CATEGORY_IDS.has(key)) return key;
  return ALIASES[key] || "unsorted";
}

function stripFences(content) {
  return String(content || "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
}

function clip(value, max) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, max);
}

function asList(value) {
  if (Array.isArray(value)) return value.map((item) => clip(item, 240)).filter(Boolean);
  if (typeof value === "string" && value.trim()) return [clip(value, 240)];
  return [];
}

function positiveInt(value) {
  const number = Math.round(Number(value));
  if (!Number.isFinite(number) || number <= 0) return null;
  return number;
}
