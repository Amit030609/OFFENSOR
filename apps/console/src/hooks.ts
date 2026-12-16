import { useEffect, useState, useCallback } from "react";
import { ApiError } from "./api.js";

export interface AsyncState<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  reload: () => void;
}

/** Load async data with loading/error state and a manual reload. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[] = []): AsyncState<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  const run = useCallback(fn, deps); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError(null);
    run()
      .then((d) => { if (live) setData(d); })
      .catch((e: unknown) => {
        if (!live) return;
        setError(e instanceof ApiError ? e.message : e instanceof Error ? e.message : "request failed");
      })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [run, nonce]);

  return { data, loading, error, reload: () => setNonce((n) => n + 1) };
}
