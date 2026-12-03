/**
 * Vercel's cron endpoint only checks callers when CRON_SECRET is set. Without
 * it, anyone could trigger a scheduled task, so on Vercel the tasks refuse to
 * run until the secret exists.
 */
export function scheduledTaskBlocked(
  name: string,
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (!env.VERCEL || env.CRON_SECRET?.trim()) return false;
  console.error(`[tasks] ${name} skipped: set CRON_SECRET so only Vercel Cron can run it`);
  return true;
}
