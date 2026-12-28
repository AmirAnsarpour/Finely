import { UserError } from "@/lib/errors";

// Four providers with the user's own key, called straight from the browser: neither the key nor the data passes through our server.
export type Provider = "anthropic" | "openai" | "google" | "custom";
export const PROVIDERS: Record<Provider, string> = { anthropic: "Anthropic (Claude)", openai: "OpenAI", google: "Google (Gemini)", custom: "سازگار با OpenAI" };
export type Connection = { provider: Provider; key: string; model: string; baseUrl: string };
export type ChatMessage = { role: "user" | "assistant"; content: string };
export type Usage = { input?: number; output?: number };

const ANTHROPIC = "https://api.anthropic.com/v1"; const GOOGLE = "https://generativelanguage.googleapis.com/v1beta";
const openAiBase = ({ provider, baseUrl }: Connection) => provider === "custom" ? baseUrl.trim().replace(/\/+$/, "") : "https://api.openai.com/v1";
function headers({ provider, key }: Connection): Record<string, string> {
  if (provider === "anthropic") return { "x-api-key": key, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" };
  if (provider === "google") return { "x-goog-api-key": key };
  return key ? { Authorization: `Bearer ${key}` } : {};
}

async function request(connection: Connection, url: string, init: RequestInit = {}) {
  let response: Response;
  try { response = await fetch(url, { ...init, headers: { ...headers(connection), ...(init.body ? { "Content-Type": "application/json" } : {}) } }); }
  catch (error) {
    if (init.signal?.aborted) throw error;
    throw new UserError(connection.provider === "custom" ? "به این نشانی وصل نشدیم. نشانی را بررسی کن؛ سرور هم باید اجازهٔ دسترسی از مرورگر (CORS) بدهد." : "به سرویس هوش مصنوعی وصل نشدیم. اینترنت یا دسترسی به آن سرویس را بررسی کن.");
  }
  if (response.ok) return response;
  console.error("[finely] ai", response.status);
  if (response.status === 401 || response.status === 403) throw new UserError("سرویس این کلید را نپذیرفت. درستی کلید و دسترسی‌اش به این مدل را بررسی کن.");
  if (response.status === 429) throw new UserError("سقف استفادهٔ این کلید پر شده است. کمی بعد دوباره امتحان کن.");
  if (response.status >= 500) throw new UserError("سرویس هوش مصنوعی الان مشکل دارد. کمی بعد دوباره امتحان کن.");
  const detail = await response.json().then((body) => (body?.error?.message ?? body?.[0]?.error?.message) as unknown, () => null);
  throw new UserError(`سرویس درخواست را رد کرد${typeof detail === "string" ? `: ${detail.slice(0, 200)}` : ` (کد ${response.status}).`}`);
}

export async function listModels(connection: Connection): Promise<string[]> {
  if (connection.provider === "google") {
    const { models = [] } = await (await request(connection, `${GOOGLE}/models?pageSize=1000`)).json() as { models?: { name: string; supportedGenerationMethods?: string[] }[] };
    return models.filter((item) => item.supportedGenerationMethods?.includes("generateContent")).map((item) => item.name.replace(/^models\//, ""));
  }
  const url = connection.provider === "anthropic" ? `${ANTHROPIC}/models?limit=1000` : `${openAiBase(connection)}/models`;
  const { data = [] } = await (await request(connection, url)).json() as { data?: { id: string }[] };
  const ids = data.map((item) => item.id);
  // OpenAI's list does not say which models can chat.
  return connection.provider === "openai" ? ids.filter((id) => !/embedding|whisper|tts|dall-e|image|audio|realtime|transcribe|moderation|sora|davinci|babbage/i.test(id)).sort() : ids;
}

type Event = {
  type?: string; delta?: { type?: string; text?: string; stop_reason?: string }; message?: { usage?: { input_tokens?: number } }; usage?: { output_tokens?: number; prompt_tokens?: number; completion_tokens?: number };
  choices?: { delta?: { content?: string }; finish_reason?: string }[];
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[]; usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
  error?: unknown;
};

/** Always streams, so a long answer cannot time out. `onText` receives everything written so far. */
export async function complete(connection: Connection, system: string, messages: ChatMessage[], onText?: (text: string) => void, signal?: AbortSignal) {
  const { provider, model } = connection;
  const [url, body] = provider === "anthropic" ? [`${ANTHROPIC}/messages`, { model, max_tokens: 16000, stream: true, system, messages }]
    : provider === "google" ? [`${GOOGLE}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, { systemInstruction: { parts: [{ text: system }] }, contents: messages.map((item) => ({ role: item.role === "assistant" ? "model" : "user", parts: [{ text: item.content }] })) }]
    : [`${openAiBase(connection)}/chat/completions`, { model, stream: true, ...(provider === "openai" ? { stream_options: { include_usage: true } } : {}), messages: [{ role: "system", content: system }, ...messages] }];
  const response = await request(connection, url, { method: "POST", body: JSON.stringify(body), signal });

  let text = ""; let stop = ""; const usage: Usage = {};
  const add = (part?: string) => { if (part) { text += part; onText?.(text); } };
  const read = (line: string) => {
    if (!line.startsWith("data:")) return;
    const data = line.slice(5).trim(); if (!data || data === "[DONE]") return;
    const event = JSON.parse(data) as Event;
    if (event.error) throw new UserError("سرویس هوش مصنوعی وسط پاسخ خطا داد. دوباره امتحان کن.");
    if (provider === "anthropic") {
      if (event.delta?.type === "text_delta") add(event.delta.text);
      stop = event.delta?.stop_reason ?? stop; usage.input = event.message?.usage?.input_tokens ?? usage.input; usage.output = event.usage?.output_tokens ?? usage.output;
    } else if (provider === "google") {
      const candidate = event.candidates?.[0]; for (const part of candidate?.content?.parts ?? []) if (!part.thought) add(part.text);
      stop = candidate?.finishReason ?? stop; usage.input = event.usageMetadata?.promptTokenCount ?? usage.input; usage.output = event.usageMetadata?.candidatesTokenCount ?? usage.output;
    } else {
      const choice = event.choices?.[0]; add(choice?.delta?.content);
      stop = choice?.finish_reason ?? stop; usage.input = event.usage?.prompt_tokens ?? usage.input; usage.output = event.usage?.completion_tokens ?? usage.output;
    }
  };
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader(); let buffer = "";
  for (;;) {
    let part: ReadableStreamReadResult<string>;
    try { part = await reader.read(); } catch (error) { if (signal?.aborted) throw error; throw new UserError("ارتباط با سرویس هوش مصنوعی وسط پاسخ قطع شد. دوباره امتحان کن."); }
    if (part.done) break;
    const lines = (buffer + part.value).split(/\r?\n/); buffer = lines.pop()!; lines.forEach(read);
  }
  read(buffer);
  if (/^(refusal|content_filter|SAFETY|PROHIBITED_CONTENT)$/.test(stop)) throw new UserError("مدل از پاسخ دادن به این درخواست خودداری کرد.");
  if (!text.trim()) throw new UserError("مدل پاسخی نداد. دوباره امتحان کن یا مدل دیگری انتخاب کن.");
  return { text, usage, cut: /^(max_tokens|length|MAX_TOKENS)$/.test(stop) };
}
