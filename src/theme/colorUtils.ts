export interface Hsl {
  /** 0 bis 360 */
  h: number;
  /** 0 bis 100 */
  s: number;
  /** 0 bis 100 */
  l: number;
}

/** Normalisiert #RGB, #RRGGBB (mit oder ohne #) zu #RRGGBB in Grossbuchstaben. */
export function normalizeHex(input: string): string | null {
  const trimmed = input.trim();
  const withHash = trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
  const long = /^#([0-9a-fA-F]{6})$/.exec(withHash);
  if (long?.[1] !== undefined) {
    return `#${long[1].toUpperCase()}`;
  }
  const short = /^#([0-9a-fA-F]{3})$/.exec(withHash);
  if (short?.[1] !== undefined) {
    const [r, g, b] = short[1].split('');
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return null;
}

export function hexToRgb(hex: string): [number, number, number] {
  const value = normalizeHex(hex) ?? '#000000';
  return [
    parseInt(value.slice(1, 3), 16),
    parseInt(value.slice(3, 5), 16),
    parseInt(value.slice(5, 7), 16),
  ];
}

export function hexToHsl(hex: string): Hsl {
  const [rr, gg, bb] = hexToRgb(hex);
  const r = rr / 255;
  const g = gg / 255;
  const b = bb / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (delta !== 0) {
    s = delta / (1 - Math.abs(2 * l - 1));
    if (max === r) {
      h = ((g - b) / delta) % 6;
    } else if (max === g) {
      h = (b - r) / delta + 2;
    } else {
      h = (r - g) / delta + 4;
    }
    h *= 60;
    if (h < 0) {
      h += 360;
    }
  }
  return { h, s: s * 100, l: l * 100 };
}

export function hslToHex(hue: number, saturation: number, lightness: number): string {
  const h = ((hue % 360) + 360) % 360;
  const s = Math.min(100, Math.max(0, saturation)) / 100;
  const l = Math.min(100, Math.max(0, lightness)) / 100;
  const a = s * Math.min(l, 1 - l);
  const channel = (n: number): number => {
    const k = (n + h / 30) % 12;
    return l - a * Math.max(-1, Math.min(k - 3, Math.min(9 - k, 1)));
  };
  const toHex = (value: number): string =>
    Math.round(value * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(channel(0))}${toHex(channel(8))}${toHex(channel(4))}`.toUpperCase();
}

/** Relative Leuchtdichte nach WCAG 2.x (0 = schwarz, 1 = weiss). */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((value) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Waehlt Schwarz oder Weiss als lesbare Textfarbe auf dem gegebenen Hintergrund. */
export function readableTextOn(backgroundHex: string): string {
  return relativeLuminance(backgroundHex) > 0.4 ? '#0A0A0F' : '#FFFFFF';
}
