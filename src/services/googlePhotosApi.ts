import {
  parsePickedItems,
  parseSession,
  PICKER_API_BASE,
  type PickedItem,
  type PickingSession,
} from './googlePure';

export type PhotosErrorCode =
  | 'api_failed'
  | 'timeout'
  | 'no_items'
  | 'download_failed'
  | 'cancelled'
  | 'storage_failed';

export class PhotosError extends Error {
  readonly code: PhotosErrorCode;

  constructor(code: PhotosErrorCode, detail?: string) {
    super(`Photos picker failed: ${code}${detail !== undefined ? ` (${detail})` : ''}`);
    this.name = 'PhotosError';
    this.code = code;
  }
}

async function call(
  token: string,
  path: string,
  init: { method: 'GET' | 'POST' | 'DELETE'; body?: unknown },
  signal: AbortSignal,
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`${PICKER_API_BASE}${path}`, {
      method: init.method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal,
    });
  } catch (error) {
    if (signal.aborted) {
      throw new PhotosError('cancelled');
    }
    throw new PhotosError('api_failed', error instanceof Error ? error.message : 'network');
  }
  if (!response.ok) {
    throw new PhotosError('api_failed', `HTTP ${response.status}`);
  }
  const text = await response.text();
  if (text.length === 0) {
    return {};
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new PhotosError('api_failed', 'invalid json');
  }
}

export async function createSession(token: string, signal: AbortSignal, maxItemCount = 50): Promise<PickingSession> {
  const data = await call(
    token,
    '/sessions',
    { method: 'POST', body: { pickingConfig: { maxItemCount: String(maxItemCount) } } },
    signal,
  );
  const session = parseSession(data);
  if (session === null) {
    throw new PhotosError('api_failed', 'invalid session');
  }
  return session;
}

export async function getSession(token: string, sessionId: string, signal: AbortSignal): Promise<PickingSession> {
  const data = await call(token, `/sessions/${encodeURIComponent(sessionId)}`, { method: 'GET' }, signal);
  const session = parseSession(data);
  if (session === null) {
    throw new PhotosError('api_failed', 'invalid session');
  }
  return session;
}

export async function listPickedItems(token: string, sessionId: string, signal: AbortSignal): Promise<PickedItem[]> {
  const all: PickedItem[] = [];
  let pageToken: string | null = null;
  for (let page = 0; page < 20; page += 1) {
    const query: string =
      `?sessionId=${encodeURIComponent(sessionId)}&pageSize=100` +
      (pageToken !== null ? `&pageToken=${encodeURIComponent(pageToken)}` : '');
    const data = await call(token, `/mediaItems${query}`, { method: 'GET' }, signal);
    const parsed = parsePickedItems(data);
    all.push(...parsed.items);
    pageToken = parsed.nextPageToken;
    if (pageToken === null) {
      break;
    }
  }
  return all;
}

export async function deleteSession(token: string, sessionId: string): Promise<void> {
  try {
    await call(token, `/sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE' }, new AbortController().signal);
  } catch {
    // Aufraeumen ist optional; die Sitzung laeuft sonst von selbst ab
  }
}
