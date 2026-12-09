import { vi } from "vitest";

export interface Call {
  method: string;
  url: string;
  body: unknown;
}

type Responder = (call: Call) => unknown;

/**
 * Stub ``fetch`` with a route table: ``"POST /api/move"`` → JSON body (or a
 * function of the call). Unmatched routes return 404. Returns the call log.
 */
export function mockFetch(routes: Record<string, unknown | Responder>): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const method = (init?.method ?? "GET").toUpperCase();
      const url = String(input);
      const raw = init?.body;
      let body: unknown = raw;
      if (typeof raw === "string") {
        try {
          body = JSON.parse(raw);
        } catch {
          body = raw;
        }
      }
      const call = { method, url, body };
      calls.push(call);
      const route = routes[`${method} ${url}`];
      if (route === undefined) return new Response(JSON.stringify({ detail: "not found" }), { status: 404 });
      const value = typeof route === "function" ? (route as Responder)(call) : route;
      if (typeof value === "string") {
        return new Response(value, { headers: { "content-type": "text/plain" } });
      }
      return new Response(JSON.stringify(value), { headers: { "content-type": "application/json" } });
    }),
  );
  return calls;
}
