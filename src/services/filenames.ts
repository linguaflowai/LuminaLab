/** Erzeugt einen sicheren, eindeutigen Dateinamen. */
export function safeFilename(id: string, filename: string): string {
  const cleaned = filename
    .replace(/[\\/:*?"<>|\u0000-\u001F]/g, '_')
    .replace(/^\.+/, '')
    .slice(-80);
  const prefix = id.replace(/[^A-Za-z0-9]/g, '').slice(0, 10) || 'item';
  return `${prefix}_${cleaned.length > 0 ? cleaned : 'media'}`;
}
