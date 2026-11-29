import { useEffect, useState } from "react";
import { api, ApiError } from "../api.ts";
import { useAdmin } from "./context.tsx";
export function useAdminDetail<T>(path: string, revision: number) {
  const { expired } = useAdmin();
  const [attempt, setAttempt] = useState(0);
  const key = path + "|" + revision + "|" + attempt;
  const [state, setState] = useState<{
    key: string;
    result?: T;
    error?: string;
  }>();
  useEffect(() => {
    const controller = new AbortController();
    api<T>(path, { signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) setState({ key, result });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) expired();
        else setState({ key, error: error.message });
      });
    return () => controller.abort();
  }, [key, path, expired]);
  return {
    result: state?.key === key ? state.result : undefined,
    error: state?.key === key ? state.error : undefined,
    retry: () => setAttempt((n) => n + 1),
  };
}
