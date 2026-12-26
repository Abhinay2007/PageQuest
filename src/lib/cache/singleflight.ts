const inFlight = new Map<string, Promise<unknown>>();

/**
 * Coalesce concurrent work for the same key inside one server process.
 * All callers share the same promise (and its error); the entry is removed once settled.
 */
export function singleflight<T>(key: string, loader: () => Promise<T>): Promise<T> {
  const existing = inFlight.get(key) as Promise<T> | undefined;
  if (existing) return existing;

  let promise: Promise<T>;
  try {
    promise = loader();
  } catch (error) {
    promise = Promise.reject(error);
  }
  inFlight.set(key, promise);
  const cleanup = () => {
    if (inFlight.get(key) === promise) {
      inFlight.delete(key);
    }
  };
  void promise.then(cleanup, cleanup);
  return promise;
}
