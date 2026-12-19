"use client";
import { useCallback, useEffect, useRef, useState } from "react";

export class ApiError extends Error {
  constructor(public status: number, message: string, public fields?: Record<string, string>) { super(message); }
}

type Opts = Omit<RequestInit, "body"> & { body?: unknown };

export async function api<T = unknown>(path: string, opts: Opts = {}): Promise<T> {
  const { body, headers, ...rest } = opts;
  const res = await fetch(`/api${path}`, {
    credentials: "include",
    headers: body !== undefined ? { "Content-Type": "application/json", ...headers } : headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    ...rest,
  });
  if (res.ok) return (res.status === 204 ? undefined : await res.json()) as T;
  let msg = res.statusText || "Something went wrong";
  let fields: Record<string, string> | undefined;
  let json = false;
  try {
    const j = await res.json();
    json = true;
    if (typeof j.detail === "string") msg = j.detail;
    else if (Array.isArray(j.detail)) {
      fields = Object.fromEntries(j.detail.map((d: { loc: string[]; msg: string }) => [d.loc.at(-1), d.msg.replace(/^Value error, /, "")]));
      msg = Object.values(fields)[0] ?? msg;
    }
  } catch { /* non-JSON error body */ }
  // A non-JSON 5xx comes from the Next proxy itself: the API isn't reachable.
  if (res.status >= 500) msg = json ? "The server had a problem. Please try again." : "Can't reach the IskoFinder API. Is the backend running on port 8000?";
  throw new ApiError(res.status, msg, fields);
}

/** The token of an emailed link (…#token=…). After the #, so it never reaches a server log. */
export const linkToken = () => new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "";

/** Small fetch hook: data + loading + error + reload, keeping stale data while revalidating. */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | undefined>();
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(!!path);
  const [prevPath, setPrevPath] = useState(path);
  if (path !== prevPath) { setPrevPath(path); setLoading(!!path); }
  const seq = useRef(0);
  const fetchInto = useCallback((p: string) => {
    const n = ++seq.current;
    return api<T>(p).then(
      (d) => { if (n === seq.current) { setData(d); setError(null); } },
      (e) => { if (n === seq.current) setError(e instanceof ApiError ? e : new ApiError(0, "Network error. Check your connection.")); },
    ).finally(() => { if (n === seq.current) setLoading(false); });
  }, []);
  useEffect(() => { if (path) fetchInto(path); }, [path, fetchInto]);
  const reload = useCallback(async () => { if (path) { setLoading(true); await fetchInto(path); } }, [path, fetchInto]);
  return { data, error, loading, reload, setData };
}
