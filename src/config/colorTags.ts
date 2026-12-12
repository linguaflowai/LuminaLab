import type { ColorTag } from '../types/project';

/** Feste Anzeigefarben der Farb-Tags (unabhaengig vom gewaehlten Theme, damit sie ueberall gleich aussehen). */
export const COLOR_TAG_HEX: Readonly<Record<ColorTag, string>> = {
  red: '#E5484D',
  orange: '#F76B15',
  yellow: '#FFC53D',
  green: '#30A46C',
  blue: '#3E63DD',
  purple: '#8E4EC6',
};
