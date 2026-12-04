/**
 * Asks booktol.com whether this verified Booktol user has an active paid plan.
 * Same contract the Keywords API uses: {active, status, plan, subject}; only active/trialing pass,
 * and the answer must be about the same subject as the verified token. Anything odd fails closed.
 */
export type AccessResult = "paid" | "unpaid" | "signed-out" | "unavailable";

export const ACCESS_STATUSES = new Set(["active", "trialing"]);
const MAX_BYTES = 8192;

export interface AccessOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  /** Waits before each retry; the first try has no wait. */
  retryDelaysMs?: number[];
  sleep?: (ms: number) => Promise<void>;
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** One request. "retry" = network trouble or a server error, worth asking again. */
async function once(accessUrl: string, token: string, subject: string, fetchImpl: typeof fetch, timeoutMs: number): Promise<AccessResult | "retry"> {
  let res: Response;
  try {
    res = await fetchImpl(accessUrl, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    return "retry";
  }
  if (res.status === 401) return "signed-out";
  if (res.status === 403) return "unpaid";
  if (res.status !== 200) return res.status >= 500 || res.status === 429 ? "retry" : "unavailable";
  if (!(res.headers.get("content-type") ?? "").toLowerCase().includes("application/json")) return "unavailable";
  let body: unknown;
  try {
    const text = await res.text();
    if (text.length > MAX_BYTES) return "unavailable";
    body = JSON.parse(text);
  } catch {
    return "retry";
  }
  const a = body as { active?: unknown; status?: unknown; plan?: unknown; subject?: unknown };
  if (!a || typeof a !== "object" || typeof a.active !== "boolean" || typeof a.subject !== "string" || a.subject !== subject || typeof a.status !== "string" || !a.status || (a.plan != null && typeof a.plan !== "string")) {
    return "unavailable";
  }
  return a.active === true && ACCESS_STATUSES.has(a.status.toLowerCase()) ? "paid" : "unpaid";
}

export async function checkPaidAccess(accessUrl: string, token: string, subject: string, opts: AccessOptions = {}): Promise<AccessResult> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const delays = opts.retryDelaysMs ?? [250, 750];
  const sleep = opts.sleep ?? wait;
  for (let i = 0; i <= delays.length; i++) {
    if (i > 0) await sleep(delays[i - 1]);
    const r = await once(accessUrl, token, subject, fetchImpl, opts.timeoutMs ?? 2500);
    if (r !== "retry") return r;
  }
  return "unavailable";
}
