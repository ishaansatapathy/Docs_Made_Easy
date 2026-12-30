/** Runs once when the server starts. */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { ENGINE_BACKUP: folder, ALERT_URL: url } = process.env;
  if (!folder && !url) return;
  const [{ everyDay }, { watch }, { store }] = await Promise.all([import('./engine/backup'), import('./engine/alert'), import('./engine/store')]);
  if (folder) everyDay(store, folder);
  if (url) watch(store, url);
}
