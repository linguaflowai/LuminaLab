/**
 * Laedt alle Teile, die @shopify/react-native-skia importieren, erst bei Bedarf.
 * Schlaegt das Laden fehl (z. B. wegen einer nicht passenden Skia-Version), liefert die Funktion
 * die Fehlermeldung zurueck, statt die ganze App beim Start abstuerzen zu lassen.
 */
export type LoadResult<T> = { ok: true; value: T } | { ok: false; message: string };

type PreviewModule = typeof import('../components/EditedImage');
type EditorContentModule = typeof import('../screens/EditorScreenContent');

function attempt<T>(factory: () => T): LoadResult<T> {
  try {
    return { ok: true, value: factory() };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
}

let previewCache: LoadResult<PreviewModule> | null = null;
let contentCache: LoadResult<EditorContentModule> | null = null;

export function loadEditedImageModule(): LoadResult<PreviewModule> {
  if (previewCache === null) {
    previewCache = attempt(() => require('../components/EditedImage') as PreviewModule);
  }
  return previewCache;
}

export function loadEditorContentModule(): LoadResult<EditorContentModule> {
  if (contentCache === null) {
    contentCache = attempt(() => require('../screens/EditorScreenContent') as EditorContentModule);
  }
  return contentCache;
}
