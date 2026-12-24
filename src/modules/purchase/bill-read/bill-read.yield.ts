/**
 * OCR "Read bill": reading a bill is plain computing, and the server has one thread for billing too. The long steps
 * therefore stop between two pieces of work and let the waiting requests run. No DB, no result depends on it.
 */

/** A pause that does nothing until `ms` of work have gone by since the last one, then lets everything that waits run first. */
export function breather(ms = 20): () => Promise<void> {
  let since = performance.now();
  return async () => {
    if (performance.now() - since < ms) return;
    await new Promise<void>((resolve) => setImmediate(resolve));
    since = performance.now();
  };
}

/** Runs the steps to their end in one go (tests, small inputs). */
export function runSteps<T>(steps: Generator<void, T>): T {
  for (;;) { const s = steps.next(); if (s.done) return s.value; }
}

/** Runs the same steps, letting other requests in between. */
export async function runStepsAsync<T>(steps: Generator<void, T>, breathe = breather()): Promise<T> {
  for (;;) { const s = steps.next(); if (s.done) return s.value; await breathe(); }
}
