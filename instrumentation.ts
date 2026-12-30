/** Runs once when the server starts. */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || !process.env.ENGINE_BACKUP) return;
  const [{ everyDay }, { store }] = await Promise.all([import('./engine/backup'), import('./engine/store')]);
  everyDay(store, process.env.ENGINE_BACKUP);
}
