import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  getBillingStatus,
  getTrialState,
  purchasePro,
  type PurchaseOutcome,
} from '../../modules/luminalab-video';

/** Produkt-ID des Einmal-Kaufs in der Google Play Console. */
export const PRO_PRODUCT_ID = 'luminalab_pro';

/** Testzeitraum in Tagen ab Erstinstallation (gesichert ueber Android Keystore). */
export const TRIAL_DAYS = 7;

/** Maximale Anzahl importierter oder aufgenommener Medien in der Testphase. */
export const TRIAL_MAX_IMPORTS = 25;

const DAY_MS = 24 * 60 * 60 * 1000;
const STORAGE_IMPORT_HIGHWATER = 'luminalab:trial-import-count:v1';
const STORAGE_PURCHASED_CACHE = 'luminalab:pro-purchased:v1';
const STORAGE_DEV_SIMULATE_TRIAL = 'luminalab:dev-simulate-trial:v1';

export interface ProAccessStatus {
  unlocked: boolean;
  isDeveloperBuild: boolean;
  simulatingTrial: boolean;
  purchased: boolean;
  billingAvailable: boolean;
  price: string;
  daysLeft: number;
  importsUsed: number;
  importsLeft: number;
  limitReached: boolean;
  reason: 'time' | 'imports' | null;
}

async function readInt(key: string): Promise<number> {
  try {
    const raw = await AsyncStorage.getItem(key);
    const num = raw !== null ? Number(raw) : 0;
    return Number.isFinite(num) && num > 0 ? Math.floor(num) : 0;
  } catch {
    return 0;
  }
}

async function readBool(key: string): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(key)) === '1';
  } catch {
    return false;
  }
}

async function writeBool(key: string, value: boolean): Promise<void> {
  try {
    if (value) {
      await AsyncStorage.setItem(key, '1');
    } else {
      await AsyncStorage.removeItem(key);
    }
  } catch {
    // Speicherfehler ignorieren
  }
}

/** Erhoeht den dauerhaften Import-Zaehler (sinkt beim Loeschen von Medien nicht wieder). */
export async function recordMediaImports(addedCount: number, currentLibraryCount: number): Promise<void> {
  const prev = await readInt(STORAGE_IMPORT_HIGHWATER);
  const next = Math.max(prev + Math.max(0, addedCount), Math.max(0, currentLibraryCount));
  if (next > prev) {
    try {
      await AsyncStorage.setItem(STORAGE_IMPORT_HIGHWATER, String(next));
    } catch {
      // Speicherfehler ignorieren
    }
  }
}

/** Schaltet fuer Entwickler-Builds die Simulation der Testphase ein oder aus. */
export async function setDevSimulateTrial(enabled: boolean): Promise<void> {
  await writeBool(STORAGE_DEV_SIMULATE_TRIAL, enabled);
}

/** Ermittelt den aktuellen Vollversions- und Testphasen-Status. */
export async function checkProAccess(currentLibraryCount = 0): Promise<ProAccessStatus> {
  const [trial, billing, cachedPurchased, storedImports, simulateFlag] = await Promise.all([
    getTrialState(),
    getBillingStatus(PRO_PRODUCT_ID),
    readBool(STORAGE_PURCHASED_CACHE),
    readInt(STORAGE_IMPORT_HIGHWATER),
    readBool(STORAGE_DEV_SIMULATE_TRIAL),
  ]);

  let purchased = billing.purchased || cachedPurchased;
  if (billing.purchased && !cachedPurchased) {
    await writeBool(STORAGE_PURCHASED_CACHE, true);
  }

  const importsUsed = Math.max(storedImports, Math.max(0, currentLibraryCount));
  if (importsUsed > storedImports) {
    try {
      await AsyncStorage.setItem(STORAGE_IMPORT_HIGHWATER, String(importsUsed));
    } catch {
      // Speicherfehler ignorieren
    }
  }

  const elapsedMs = Math.max(0, trial.effectiveNowMs - trial.firstInstallMs);
  const totalTrialMs = TRIAL_DAYS * DAY_MS;
  const remainingMs = Math.max(0, totalTrialMs - elapsedMs);
  const daysLeft = remainingMs > 0 ? Math.ceil(remainingMs / DAY_MS) : 0;
  const importsLeft = Math.max(0, TRIAL_MAX_IMPORTS - importsUsed);

  const simulatingTrial = trial.isDeveloperBuild && simulateFlag;
  const devBypass = trial.isDeveloperBuild && !simulatingTrial;
  const unlocked = purchased || devBypass;

  const timeExpired = remainingMs <= 0;
  const importsExpired = importsUsed >= TRIAL_MAX_IMPORTS;
  const limitReached = !unlocked && (timeExpired || importsExpired);
  const reason: 'time' | 'imports' | null = !limitReached ? null : timeExpired ? 'time' : 'imports';

  return {
    unlocked,
    isDeveloperBuild: trial.isDeveloperBuild,
    simulatingTrial,
    purchased,
    billingAvailable: billing.available,
    price: billing.price,
    daysLeft,
    importsUsed,
    importsLeft,
    limitReached,
    reason,
  };
}

/** Startet den Google-Play-Kauf fuer die Vollversion und speichert den Kaufstatus lokal. */
export async function buyProVersion(): Promise<PurchaseOutcome> {
  const outcome = await purchasePro(PRO_PRODUCT_ID);
  if (outcome.purchased) {
    await writeBool(STORAGE_PURCHASED_CACHE, true);
  }
  return outcome;
}

/** Prueft erneut beim Google Play Store, ob bereits ein Kauf vorliegt (Kauf wiederherstellen). */
export async function restoreProPurchase(): Promise<boolean> {
  const billing = await getBillingStatus(PRO_PRODUCT_ID);
  if (billing.purchased) {
    await writeBool(STORAGE_PURCHASED_CACHE, true);
    return true;
  }
  return false;
}
