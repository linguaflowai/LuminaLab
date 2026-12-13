/**
 * Erweitert app.json um Werte, die erst beim Build bekannt sind.
 * GOOGLE_WEB_CLIENT_ID und GOOGLE_WEB_CLIENT_SECRET kommen aus den GitHub-Einstellungen (siehe Workflow "APK bauen").
 * Ohne diese Werte baut die App trotzdem; die Google-Anbindung ist dann nur mit selbst eingetragenen Daten nutzbar.
 */
function readEnv(name) {
  const value = process.env[name];
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

module.exports = ({ config }) => ({
  ...config,
  extra: {
    ...(config.extra ?? {}),
    googleWebClientId: readEnv('GOOGLE_WEB_CLIENT_ID'),
    googleWebClientSecret: readEnv('GOOGLE_WEB_CLIENT_SECRET'),
  },
});
