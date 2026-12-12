import { getSecret } from './secureStorage';
import { readFileBase64 } from './mediaStorage';

// Modellname wie im Uebersetzungsskript; bei Bedarf hier anpassen.
const MODEL = 'gemini-3.5-flash-lite';
const API = 'https://generativelanguage.googleapis.com/v1beta';
const MAX_BYTES = 12 * 1024 * 1024;

export type VisionErrorCode = 'missing_key' | 'too_large' | 'request_failed' | 'invalid_answer';

export class VisionError extends Error {
  readonly code: VisionErrorCode;

  constructor(code: VisionErrorCode) {
    super(`Image analysis failed: ${code}`);
    this.name = 'VisionError';
    this.code = code;
  }
}

export interface VisionResult {
  description: string;
  keywords: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Prueft und bereinigt die Antwort des Modells. */
export function parseVisionAnswer(text: string): VisionResult {
  const cleaned = text.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  let data: unknown;
  try {
    data = JSON.parse(cleaned);
  } catch {
    throw new VisionError('invalid_answer');
  }
  if (!isRecord(data)) {
    throw new VisionError('invalid_answer');
  }
  const description = typeof data.description === 'string' ? data.description.trim().slice(0, 500) : '';
  const rawTags = Array.isArray(data.tags) ? data.tags : [];
  const keywords: string[] = [];
  for (const tag of rawTags) {
    if (typeof tag !== 'string') {
      continue;
    }
    const word = tag.trim().toLocaleLowerCase().slice(0, 40);
    if (word.length > 0 && !keywords.includes(word)) {
      keywords.push(word);
    }
    if (keywords.length >= 10) {
      break;
    }
  }
  if (description.length === 0 && keywords.length === 0) {
    throw new VisionError('invalid_answer');
  }
  return { description, keywords };
}

/** Sendet das Bild mit dem eigenen Gemini-Schluessel des Nutzers zur Analyse (Beschreibung und Schlagwoerter). */
export async function analyzeImage(fileUri: string, mimeType: string, language: string): Promise<VisionResult> {
  const key = await getSecret('geminiApiKey');
  if (key === null) {
    throw new VisionError('missing_key');
  }
  const { base64, size } = await readFileBase64(fileUri);
  if (size > MAX_BYTES) {
    throw new VisionError('too_large');
  }

  const prompt =
    `Analyze this image. Answer in the language with code "${language}". ` +
    'Return ONLY a JSON object: {"description": one or two short sentences describing the image, ' +
    '"tags": 3 to 8 short single-word or two-word keywords}.';

  let response: Response;
  try {
    response = await fetch(`${API}/models/${MODEL}:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ inline_data: { mime_type: mimeType, data: base64 } }, { text: prompt }] }],
        generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
      }),
    });
  } catch {
    throw new VisionError('request_failed');
  }
  if (!response.ok) {
    throw new VisionError('request_failed');
  }
  const data: unknown = await response.json();
  const candidates = isRecord(data) && Array.isArray(data.candidates) ? data.candidates : [];
  const first = candidates[0];
  const content = isRecord(first) && isRecord(first.content) ? first.content : null;
  const parts = content !== null && Array.isArray(content.parts) ? content.parts : [];
  const text = parts.map((part) => (isRecord(part) && typeof part.text === 'string' ? part.text : '')).join('');
  return parseVisionAnswer(text);
}
