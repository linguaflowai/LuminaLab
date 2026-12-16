// Platzhalter. Wird im Workflow durch scripts/generate-native-licenses.mjs ueberschrieben.
export interface GeneratedNativeLicense {
  n: string;
  v: string;
  l: string;
  k: 'apache' | 'mit' | 'bsd3' | 'other';
  c: string;
  u: string;
}

export const GENERATED_NATIVE_LICENSES: GeneratedNativeLicense[] = [];
