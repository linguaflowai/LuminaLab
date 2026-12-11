import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking } from 'react-native';

import { addMediaItems } from '../db/projectsRepository';
import { GoogleAuthError, getAccessToken } from '../services/googleAuth';
import {
  createSession,
  deleteSession,
  getSession,
  listPickedItems,
  PhotosError,
} from '../services/googlePhotosApi';
import { buildDownloadUrl, safeFilename, type PickedItem } from '../services/googlePure';
import { downloadToProject } from '../services/mediaStorage';
import type { NewMediaItem } from '../types/project';

export type ImportPhase = 'idle' | 'authorizing' | 'creating' | 'waiting' | 'downloading' | 'done' | 'error';

export type ImportErrorCode =
  | 'missing_client_id'
  | 'auth_cancelled'
  | 'auth_failed'
  | 'api_failed'
  | 'timeout'
  | 'no_items'
  | 'download_failed'
  | 'cancelled'
  | 'storage_failed';

export interface ImportState {
  phase: ImportPhase;
  current: number;
  total: number;
  added: number;
  failed: number;
  errorCode: ImportErrorCode | null;
  pickerUri: string | null;
}

const INITIAL: ImportState = {
  phase: 'idle',
  current: 0,
  total: 0,
  added: 0,
  failed: 0,
  errorCode: null,
  pickerUri: null,
};

/** Wartet die angegebene Zeit, bis die App wieder aktiv wird oder bis abgebrochen wird. */
function sleepOrWake(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const finish = (): void => {
      clearTimeout(timer);
      subscription.remove();
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    const subscription = AppState.addEventListener('change', (status) => {
      if (status === 'active') {
        finish();
      }
    });
    signal.addEventListener('abort', finish);
  });
}

function toErrorCode(error: unknown): ImportErrorCode {
  if (error instanceof GoogleAuthError) {
    return error.code === 'missing_client_id'
      ? 'missing_client_id'
      : error.code === 'cancelled'
        ? 'auth_cancelled'
        : 'auth_failed';
  }
  if (error instanceof PhotosError) {
    return error.code;
  }
  return 'api_failed';
}

export function useGooglePhotosImport(projectId: string, onFinished: () => void) {
  const [state, setState] = useState<ImportState>(INITIAL);
  const controllerRef = useRef<AbortController | null>(null);
  const runningRef = useRef(false);

  useEffect(
    () => () => {
      controllerRef.current?.abort();
    },
    [],
  );

  const patch = useCallback((changes: Partial<ImportState>): void => {
    setState((prev) => ({ ...prev, ...changes }));
  }, []);

  const start = useCallback(async (): Promise<void> => {
    if (runningRef.current) {
      return;
    }
    runningRef.current = true;
    const controller = new AbortController();
    controllerRef.current = controller;
    const { signal } = controller;
    let sessionId: string | null = null;
    let sessionToken: string | null = null;

    try {
      setState({ ...INITIAL, phase: 'authorizing' });
      const token = await getAccessToken();
      sessionToken = token;

      patch({ phase: 'creating' });
      let session = await createSession(token, signal);
      sessionId = session.id;
      patch({ phase: 'waiting', pickerUri: session.pickerUri });
      await Linking.openURL(session.pickerUri);

      const deadline = Date.now() + session.timeoutMs;
      while (!session.mediaItemsSet) {
        if (signal.aborted) {
          throw new PhotosError('cancelled');
        }
        if (Date.now() > deadline) {
          throw new PhotosError('timeout');
        }
        await sleepOrWake(session.pollIntervalMs, signal);
        if (signal.aborted) {
          throw new PhotosError('cancelled');
        }
        session = await getSession(await getAccessToken(), session.id, signal);
      }

      const picked = await listPickedItems(await getAccessToken(), session.id, signal);
      if (picked.length === 0) {
        throw new PhotosError('no_items');
      }

      patch({ phase: 'downloading', total: picked.length, current: 0 });
      const downloaded: NewMediaItem[] = [];
      let failed = 0;
      for (const [index, item] of picked.entries()) {
        if (signal.aborted) {
          throw new PhotosError('cancelled');
        }
        patch({ current: index + 1 });
        try {
          downloaded.push(await downloadItem(item, projectId, await getAccessToken()));
        } catch {
          failed += 1;
        }
      }
      if (downloaded.length === 0) {
        throw new PhotosError('download_failed');
      }
      try {
        await addMediaItems(projectId, downloaded);
      } catch {
        throw new PhotosError('storage_failed');
      }
      patch({ phase: 'done', added: downloaded.length, failed, errorCode: null });
      onFinished();
    } catch (error) {
      const code = signal.aborted ? 'cancelled' : toErrorCode(error);
      patch({ phase: 'error', errorCode: code });
    } finally {
      if (sessionId !== null && sessionToken !== null) {
        await deleteSession(sessionToken, sessionId);
      }
      runningRef.current = false;
      controllerRef.current = null;
    }
  }, [onFinished, patch, projectId]);

  const cancel = useCallback((): void => {
    controllerRef.current?.abort();
  }, []);

  const reset = useCallback((): void => {
    setState(INITIAL);
  }, []);

  return { state, start, cancel, reset };
}

async function downloadItem(item: PickedItem, projectId: string, token: string): Promise<NewMediaItem> {
  const uri = await downloadToProject(buildDownloadUrl(item), projectId, safeFilename(item.id, item.filename), {
    Authorization: `Bearer ${token}`,
  });
  return {
    kind: item.kind,
    source: 'google_photos',
    filename: item.filename,
    mimeType: item.mimeType,
    width: item.width,
    height: item.height,
    fileUri: uri,
  };
}
