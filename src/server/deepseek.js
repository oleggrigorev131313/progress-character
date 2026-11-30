const ENDPOINT = "https://api.deepseek.com/chat/completions";

export async function deepseekChat(env, { system, user, maxTokens }) {
  const key = env?.DEEPSEEK_API_KEY;
  if (typeof key !== "string" || key.length === 0) {
    const error = new Error("Ключ DeepSeek не задан");
    error.code = "no_key";
    throw error;
  }
  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      authorization: `Bearer ${key}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: "deepseek-chat",
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      response_format: { type: "json_object" },
      max_tokens: maxTokens,
      temperature: 0.2,
    }),
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) {
    const error = new Error(`DeepSeek ${response.status}`);
    error.code = "upstream";
    throw error;
  }
  const payload = await response.json();
  const content = payload?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    const error = new Error("Пустой ответ DeepSeek");
    error.code = "empty";
    throw error;
  }
  return content;
}
