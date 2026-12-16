// Platzhalter. Wird im Workflow durch scripts/generate-licenses.mjs mit dem echten Abhaengigkeitsbaum ueberschrieben.
export interface GeneratedLicense {
  n: string;
  v: string;
  l: string;
  c: string;
  u: string;
  t: number;
}

export const GENERATED_LICENSES_AT: string | null = null;
export const GENERATED_LICENSE_TEXTS: string[] = [];
export const GENERATED_LICENSES: GeneratedLicense[] = [];
