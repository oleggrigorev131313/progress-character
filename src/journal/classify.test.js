import assert from "node:assert/strict";
import test from "node:test";
import { classifyNote, parseAnalysis, parseClassification, xpForJournalCategory } from "./classify.js";

const source = "Смотрел ролик и откладывал задачу, потом вышел на пробежку 40 минут";

test("несколько пунктов и поля дохода с тренировкой", () => {
  const raw = JSON.stringify({
    items: [
      { category: "income", text: "маркетинг", comment: "доход", amount: 50000, incomeType: "active" },
      { category: "тренировка", text: "пробежка", comment: "движение", workoutType: "Бег", durationMin: 40 },
      { category: "эмоция", text: "стало легче", comment: "после пробежки", emotion: "облегчение" },
      { category: "ценное действие", text: "закрыл задачу", comment: "довел до конца" },
    ],
  });
  const items = parseClassification(raw, source);
  assert.equal(items.length, 4);
  assert.equal(items[0].category, "income");
  assert.equal(items[0].amount, 50000);
  assert.equal(items[0].incomeType, "active");
  assert.equal(items[1].category, "workout");
  assert.equal(items[1].durationMin, 40);
  assert.equal(items[1].workoutType, "Бег");
  assert.equal(items[2].emotion, "облегчение");
  assert.equal(items[3].category, "valuable_action");
  assert.equal(xpForJournalCategory("valuable_action"), 8);
  assert.equal(xpForJournalCategory("income"), 0);
  assert.equal(xpForJournalCategory("workout"), 0);
});

test("ограда json и неизвестная категория", () => {
  const raw = "```json\n{\"items\":[{\"category\":\"foo\",\"text\":\"просто мысль\",\"comment\":\"\"}]}\n```";
  const items = parseClassification(raw, source);
  assert.equal(items[0].category, "unsorted");
  assert.equal(items[0].text, "просто мысль");
});

test("битый ответ становится unsorted с исходным текстом", () => {
  const items = parseClassification("не json", source);
  assert.equal(items.length, 1);
  assert.equal(items[0].category, "unsorted");
  assert.equal(items[0].text, source);
  assert.match(items[0].comment, /Не удалось/);
});

test("сбой модели сохраняет сырую заметку", async () => {
  const result = await classifyNote(source, async () => {
    throw new Error("network");
  });
  assert.equal(result.fallback, true);
  assert.equal(result.items[0].category, "unsorted");
  assert.equal(result.items[0].text, source);
  assert.match(result.items[0].comment, /недоступен/);
});

test("разбор дня собирает три рекомендации", () => {
  const text = parseAnalysis(JSON.stringify({
    patterns: "Вечером чаще откладывает работу",
    beliefs: "Я не довожу до конца",
    procrastination: "После 21:00",
    recommendations: ["Закрыть одну задачу до ужина", "Телефон в другую комнату", "Короткая прогулка вместо ленты", "лишняя"],
  }));
  assert.match(text, /Вечером/);
  assert.match(text, /не довожу/);
  assert.match(text, /21:00/);
  assert.match(text, /1\. Закрыть/);
  assert.match(text, /3\. Короткая/);
  assert.doesNotMatch(text, /лишняя/);
});
