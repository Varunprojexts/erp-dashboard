/**
 * Every Server Action across every module returns this shape instead of
 * throwing, so client forms can show a field-level or toast error instead
 * of Next.js's generic error boundary — throwing loses the message the
 * Postgres function raised (e.g. "release the worker from Project X
 * first"), which is exactly the message the user needs to see.
 */
export type ActionResult<T = undefined> =
  | { success: true; data: T }
  | { success: false; error: string; fieldErrors?: Record<string, string[]> };

export function actionError(error: unknown, fallback = 'Something went wrong. Please try again.'): ActionResult<never> {
  const message =
    typeof error === 'string' ? error
    : error && typeof error === 'object' && 'message' in error && typeof error.message === 'string' ? error.message
    : fallback;
  // Postgres RAISE EXCEPTION messages arrive as `error.message` via
  // PostgrestError too, already human-readable (see migrations' RAISE
  // EXCEPTION text) — pass them through as-is rather than a generic string.
  return { success: false, error: message || fallback };
}

export function actionOk<T>(data: T): ActionResult<T> {
  return { success: true, data };
}
