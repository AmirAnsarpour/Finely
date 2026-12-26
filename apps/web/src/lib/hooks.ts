"use client";

import { useCallback, useEffect, useState } from "react";
import { errorMessage } from "@/lib/errors";

/** `load` must be a stable (module-level) function. Old data stays on screen while reloading. */
export function useQuery<T>(load: () => Promise<T>) {
  const [state, setState] = useState<{ data?: T; error?: string }>({});
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let live = true;
    load().then((data) => { if (live) setState({ data }); }, (error) => { if (live) setState((old) => ({ ...old, error: errorMessage(error) })); });
    return () => { live = false; };
  }, [load, version]);
  const reload = useCallback(() => setVersion((value) => value + 1), []);
  return { ...state, reload };
}

export function useAction() {
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  async function run(task: () => Promise<void>) {
    setBusy(true); setError("");
    try { await task(); } catch (reason) { setError(errorMessage(reason)); } finally { setBusy(false); }
  }
  return { busy, error, run };
}
