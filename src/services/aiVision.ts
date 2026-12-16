import { File } from 'expo-file-system';

import { getSecret } from './secureStorage';

export type AiProviderId = 'gemini' | 'groq';

export type AiVisionErrorCode =
  | 'missing_key'
  | 'invalid_key'
  | 'rate_limit'
  | 'region'
  | 'network'
  | 'failed';

export class AiVisionError extends Error {
  readonly code: AiVisionErrorCode;
  readonly detail: string;

  constructor(code: AiVisionErrorCode, detail: string) {
    super(detail);
    this.name = 'AiVisionError';
    this.code = code;
    this.detail = detail;
  }
}

export interface ImageAnalysisResult {
  description: string;
  keywords: string[];
  provider: AiProviderId;
  model: string;
}

export interface AiConnectionTestResult {
  ok: boolean;
  modelCount: number;
  detail: string;
}

const GEMINI_HOST = ['generativelanguage', 'googleapis', 'com'].join('.');
const GROQ_HOST = ['api', 'groq', 'com'].join('.');
const GEMINI_BASE = `https://${GEMINI_HOST}/v1beta`;
const GROQ_BASE = `https://${GROQ_HOST}/openai/v1`;

const GEMINI_MODELS: readonly string[] = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
];

const GROQ_VISION_MODELS: readonly string[] = [
  'meta-llama/llama-4-scout-17b-16e-instruct',
];

const VISION_TIMEOUT_MS = 35_000;
const TEST_TIMEOUT_MS = 12_000;
const MODEL_BLOCK_MS = 2 * 60 * 1000;
const PROVIDER_COOLDOWN_MS = 3 * 60 * 1000;

const blockedModels = new Map<string, number>();
const blockedProviders = new Map<AiProviderId, number>();

let healedGemini: { model: string | null } | null = null;
let healingPromise: Promise<string | null> | null = null;

export function resetAiVisionBlocks(): void {
  blockedModels.clear();
  blockedProviders.clear();
  healedGemini = null;
}

function redact(text: string, key: string): string {
  const withoutKey = key.length > 0 ? text.split(key).join('***') : text;
  return withoutKey.replace(/[A-Za-z0-9_-]{32,}/g, '***');
}

function extractReason(raw: string): string {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === 'object' && parsed !== null) {
      const record = parsed as Record<string, unknown>;
      const errObj = typeof record['error'] === 'object' && record['error'] !== null
        ? (record['error'] as Record<string, unknown>)
        : record;
      const parts = [errObj['code'], errObj['status'], errObj['message'] ?? record['message']]
        .filter((part): part is string | number => typeof part === 'string' || typeof part === 'number')
        .map((part) => String(part).trim())
        .filter((part) => part.length > 0);
      if (parts.length > 0) {
        return Array.from(new Set(parts)).join(' · ').slice(0, 220);
      }
    }
  } catch {
    // Fallback auf gekuerzten Rohtext
  }
  return raw.replace(/\s+/g, ' ').trim().slice(0, 180);
}

function classifyHttp(provider: AiProviderId, status: number, raw: string): AiVisionErrorCode {
  if (status === 429 || status === 402 || status === 413) {
    return 'rate_limit';
  }
  if (provider === 'gemini') {
    if (/FAILED_PRECONDITION/.test(raw)) {
      return 'region';
    }
    if (status === 401 || status === 403 || (status === 400 && /API key/i.test(raw))) {
      return 'invalid_key';
    }
  } else if (status === 401 || status === 403) {
    return 'invalid_key';
  }
  return 'failed';
}

function isSwitchableStatus(status: number | null): boolean {
  return status === 404 || status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

function pickLiteModel(models: readonly string[]): string | null {
  let best: { name: string; major: number; minor: number } | null = null;
  for (const name of models) {
    const match = name.match(/^gemini-(\d+)(?:\.(\d+))?-flash-lite(?:-\d+)?$/);
    if (match === null) {
      continue;
    }
    const major = Number(match[1]);
    const minor = match[2] !== undefined ? Number(match[2]) : 0;
    const better =
      best === null ||
      major > best.major ||
      (major === best.major && minor > best.minor) ||
      (major === best.major && minor === best.minor && name.length < best.name.length);
    if (better) {
      best = { name, major, minor };
    }
  }
  return best !== null ? best.name : null;
}

async function fetchProviderModels(
  provider: AiProviderId,
  apiKey: string,
): Promise<{ ok: boolean; models: string[]; detail: string }> {
  const url = provider === 'gemini' ? `${GEMINI_BASE}/models?pageSize=200` : `${GROQ_BASE}/models`;
  const headers: Record<string, string> =
    provider === 'gemini' ? { 'x-goog-api-key': apiKey } : { Authorization: `Bearer ${apiKey}` };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    const raw = await res.text();
    clearTimeout(timer);
    const safeBody = redact(raw, apiKey);
    if (!res.ok) {
      return { ok: false, models: [], detail: `HTTP ${res.status} · ${extractReason(safeBody)}` };
    }
    const json: unknown = JSON.parse(raw);
    let models: string[] = [];
    if (provider === 'gemini' && typeof json === 'object' && json !== null && Array.isArray((json as { models?: unknown }).models)) {
      const list = (json as { models: { name?: unknown; supportedGenerationMethods?: unknown }[] }).models;
      models = list
        .filter(
          (m) =>
            Array.isArray(m.supportedGenerationMethods) &&
            m.supportedGenerationMethods.includes('generateContent') &&
            typeof m.name === 'string',
        )
        .map((m) => String(m.name).replace(/^models\//, ''));
    } else if (typeof json === 'object' && json !== null && Array.isArray((json as { data?: unknown }).data)) {
      const list = (json as { data: { id?: unknown }[] }).data;
      models = list.map((m) => (typeof m.id === 'string' ? m.id : '')).filter((id) => id.length > 0);
    }
    return { ok: true, models, detail: '' };
  } catch (error) {
    clearTimeout(timer);
    const msg = controller.signal.aborted
      ? 'Timeout'
      : redact(String((error as Error)?.message ?? error), apiKey);
    return { ok: false, models: [], detail: msg };
  }
}

/** Prueft den gespeicherten API-Schluessel eines Anbieters live gegen die Modell-API. */
export async function testAiConnection(provider: AiProviderId): Promise<AiConnectionTestResult> {
  const secretName = provider === 'gemini' ? 'geminiApiKey' : 'groqApiKey';
  const apiKey = await getSecret(secretName);
  if (apiKey === null) {
    return { ok: false, modelCount: 0, detail: 'No key saved' };
  }
  const res = await fetchProviderModels(provider, apiKey);
  if (!res.ok) {
    return { ok: false, modelCount: 0, detail: res.detail };
  }
  if (provider === 'gemini') {
    const lite = pickLiteModel(res.models);
    if (lite !== null) {
      healedGemini = { model: lite };
    }
  }
  return { ok: true, modelCount: res.models.length, detail: '' };
}

async function fetchGeminiLiteModel(apiKey: string): Promise<string | null> {
  if (healedGemini !== null) {
    return healedGemini.model;
  }
  if (healingPromise !== null) {
    return healingPromise;
  }
  healingPromise = (async () => {
    const res = await fetchProviderModels('gemini', apiKey);
    const found = res.ok ? pickLiteModel(res.models) : null;
    healedGemini = { model: found };
    return found;
  })().finally(() => {
    healingPromise = null;
  });
  return healingPromise;
}

function getAvailableChain(provider: AiProviderId, baseModels: readonly string[], healed: string | null): string[] {
  const combined = [...(healed !== null ? [healed] : []), ...baseModels];
  const unique = combined.filter((m, idx) => combined.indexOf(m) === idx);
  const now = Date.now();
  const ready = unique.filter((m) => (blockedModels.get(`${provider}:${m}`) ?? 0) <= now);
  return ready.length > 0 ? ready : unique;
}
interface SingleAttemptResult {
  ok: boolean;
  text: string;
  status: number | null;
  code: AiVisionErrorCode;
  detail: string;
}

function buildPrompts(languageName: string): { system: string; user: string } {
  const system =
    'You analyze photos and screenshots for a personal media library. ' +
    'Respond strictly with valid JSON matching: {"description": "...", "keywords": ["..."]}. ' +
    'Do not wrap the JSON in markdown fences.';
  const user =
    `Analyze this image and write the result in ${languageName}.\n` +
    '1. "description": 1 to 2 concise sentences describing what is shown (subjects, scene, visible text, mood).\n' +
    '2. "keywords": 3 to 6 short lowercase single-word or two-word tags suitable for searching this image.';
  return { system, user };
}

function extractGeminiText(json: unknown): string {
  if (typeof json !== 'object' || json === null) {
    return '';
  }
  const candidates = (json as { candidates?: unknown }).candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) {
    return '';
  }
  const first = candidates[0] as { content?: { parts?: { text?: unknown }[] } };
  const parts = first?.content?.parts;
  if (!Array.isArray(parts)) {
    return '';
  }
  return parts.map((p) => (typeof p?.text === 'string' ? p.text : '')).join('');
}

function extractOpenAiText(json: unknown): string {
  if (typeof json !== 'object' || json === null) {
    return '';
  }
  const choices = (json as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || choices.length === 0) {
    return '';
  }
  const first = choices[0] as { message?: { content?: unknown } };
  const content = first?.message?.content;
  return typeof content === 'string' ? content : '';
}

async function callVisionModel(
  provider: AiProviderId,
  apiKey: string,
  model: string,
  base64Data: string,
  mimeType: string,
  languageName: string,
): Promise<SingleAttemptResult> {
  const { system, user } = buildPrompts(languageName);
  const url =
    provider === 'gemini' ? `${GEMINI_BASE}/models/${model}:generateContent` : `${GROQ_BASE}/chat/completions`;

  const headers: Record<string, string> =
    provider === 'gemini'
      ? { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' }
      : { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' };

  const body =
    provider === 'gemini'
      ? JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [
            {
              role: 'user',
              parts: [{ text: user }, { inlineData: { mimeType, data: base64Data } }],
            },
          ],
          generationConfig: {
            temperature: 0.2,
            maxOutputTokens: 512,
            responseMimeType: 'application/json',
          },
        })
      : JSON.stringify({
          model,
          messages: [
            { role: 'system', content: system },
            {
              role: 'user',
              content: [
                { type: 'text', text: user },
                { type: 'image_url', image_url: { url: `data:${mimeType};base64,${base64Data}` } },
              ],
            },
          ],
          temperature: 0.2,
          max_tokens: 512,
        });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), VISION_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(url, { method: 'POST', headers, body, signal: controller.signal });
  } catch (error) {
    clearTimeout(timer);
    const msg = controller.signal.aborted
      ? `${model}: Timeout`
      : `${model}: ${redact(String((error as Error)?.message ?? error), apiKey)}`;
    return { ok: false, text: '', status: null, code: 'network', detail: msg };
  }

  let raw = '';
  try {
    raw = await res.text();
  } catch {
    raw = '';
  }
  clearTimeout(timer);
  const safeBody = redact(raw, apiKey);

  if (!res.ok) {
    return {
      ok: false,
      text: '',
      status: res.status,
      code: classifyHttp(provider, res.status, safeBody),
      detail: `${model}: HTTP ${res.status} · ${extractReason(safeBody)}`,
    };
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    const text = provider === 'gemini' ? extractGeminiText(parsed) : extractOpenAiText(parsed);
    if (text.trim().length === 0) {
      return { ok: false, text: '', status: res.status, code: 'failed', detail: `${model}: Empty response` };
    }
    return { ok: true, text: text.trim(), status: res.status, code: 'failed', detail: '' };
  } catch {
    return { ok: false, text: '', status: res.status, code: 'failed', detail: `${model}: Invalid JSON` };
  }
}
function parseAnalysisJson(rawText: string): { description: string; keywords: string[] } {
  const cleaned = rawText.replace(/```json|```/gi, '').trim();
  const startIdx = cleaned.indexOf('{');
  const endIdx = cleaned.lastIndexOf('}');
  const slice = startIdx !== -1 && endIdx > startIdx ? cleaned.slice(startIdx, endIdx + 1) : cleaned;
  const parsed: unknown = JSON.parse(slice);
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('Invalid analysis object');
  }
  const record = parsed as Record<string, unknown>;
  const description = typeof record['description'] === 'string' ? record['description'].trim() : '';
  const rawKeywords = Array.isArray(record['keywords']) ? record['keywords'] : [];
  const keywords = rawKeywords
    .filter((entry): entry is string => typeof entry === 'string')
    .map((entry) => entry.trim().toLocaleLowerCase().replace(/\s+/g, ' ').slice(0, 40))
    .filter((entry) => entry.length > 0)
    .slice(0, 6);

  if (description.length === 0 && keywords.length === 0) {
    throw new Error('Empty analysis');
  }
  return { description, keywords };
}

async function runProviderChain(
  provider: AiProviderId,
  apiKey: string,
  base64Data: string,
  mimeType: string,
  languageName: string,
): Promise<{ result: ImageAnalysisResult | null; lastFailure: SingleAttemptResult | null }> {
  const baseModels = provider === 'gemini' ? GEMINI_MODELS : GROQ_VISION_MODELS;
  const chain = getAvailableChain(provider, baseModels, provider === 'gemini' ? (healedGemini?.model ?? null) : null);
  let lastFailure: SingleAttemptResult | null = null;
  let count404 = 0;

  for (const model of chain) {
    const attempt = await callVisionModel(provider, apiKey, model, base64Data, mimeType, languageName);
    if (attempt.ok) {
      const parsed = parseAnalysisJson(attempt.text);
      return {
        result: { description: parsed.description, keywords: parsed.keywords, provider, model },
        lastFailure: null,
      };
    }
    lastFailure = attempt;
    if (attempt.status === 404) {
      count404 += 1;
    }
    if (!isSwitchableStatus(attempt.status) && !attempt.detail.endsWith('Timeout')) {
      break;
    }
    blockedModels.set(`${provider}:${model}`, Date.now() + MODEL_BLOCK_MS);
  }

  if (provider === 'gemini' && chain.length > 0 && count404 === chain.length) {
    const healed = await fetchGeminiLiteModel(apiKey);
    if (healed !== null && !chain.includes(healed)) {
      const healedAttempt = await callVisionModel('gemini', apiKey, healed, base64Data, mimeType, languageName);
      if (healedAttempt.ok) {
        const parsed = parseAnalysisJson(healedAttempt.text);
        return {
          result: { description: parsed.description, keywords: parsed.keywords, provider: 'gemini', model: healed },
          lastFailure: null,
        };
      }
      lastFailure = healedAttempt;
    }
  }

  return { result: null, lastFailure };
}

/**
 * Analysiert eine lokale Bilddatei mit dem gespeicherten Gemini- oder Groq-Schluessel
 * und liefert Beschreibung sowie passende Schlagwoerter.
 */
export async function analyzeImageWithAi(
  fileUri: string,
  mimeType: string | null,
  languageName: string,
): Promise<ImageAnalysisResult> {
  const [geminiKey, groqKey] = await Promise.all([getSecret('geminiApiKey'), getSecret('groqApiKey')]);
  const configured: { provider: AiProviderId; key: string }[] = [];
  if (geminiKey !== null) {
    configured.push({ provider: 'gemini', key: geminiKey });
  }
  if (groqKey !== null) {
    configured.push({ provider: 'groq', key: groqKey });
  }
  if (configured.length === 0) {
    throw new AiVisionError('missing_key', 'No API key configured');
  }

  const file = new File(fileUri);
  const base64Data = await file.base64();
  const safeMime = mimeType !== null && mimeType.startsWith('image/') ? mimeType : 'image/jpeg';

  const now = Date.now();
  const ready = configured.filter((entry) => (blockedProviders.get(entry.provider) ?? 0) <= now);
  const order = ready.length > 0 ? ready : configured;

  let firstFailure: SingleAttemptResult | null = null;
  for (const entry of order) {
    const outcome = await runProviderChain(entry.provider, entry.key, base64Data, safeMime, languageName);
    if (outcome.result !== null) {
      blockedProviders.delete(entry.provider);
      return outcome.result;
    }
    if (outcome.lastFailure !== null) {
      blockedProviders.set(entry.provider, Date.now() + PROVIDER_COOLDOWN_MS);
      if (firstFailure === null) {
        firstFailure = outcome.lastFailure;
      }
    }
  }

  throw new AiVisionError(firstFailure?.code ?? 'failed', firstFailure?.detail ?? 'AI analysis failed');
}
