import type { NextRequest } from "next/server";
const permitted =
  /^(private\/(start|finish|logout|close|cases|cases\/remove)|coverage|related|plan|ask|standards|categories|changes|labs|labs\/search|feedback|admin|admin\/sources\/[a-zA-Z0-9]+|admin\/feedback\/[a-f0-9-]+\/resolve)$/;
type Context = { params: Promise<{ path: string[] }> };
async function proxy(request: NextRequest, ctx: Context) {
  const target = (await ctx.params).path.join("/");
  if (!permitted.test(target)) return new Response(null, { status: 404 });
  const url = new URL(
    "/v1/" + target,
    process.env.API_ORIGIN ?? "http://127.0.0.1:" + (process.env.API_PORT ?? 4000),
  );
  url.search = request.nextUrl.search;
  const headers = new Headers();
  if (process.env.BIS_EDGE === "1") {
    const invite = request.headers.get("x-bis-invite");
    if (!invite || !/^[a-zA-Z0-9_.-]{1,64}$/.test(invite))
      return new Response(null, { status: 403 });
    headers.set("x-bis-invite", invite);
  }
  const secure = process.env.BIS_ORIGIN?.startsWith("https://") ?? false;
  const name = secure ? "__Host-bis" : "bis-local";
  const accountRoute = target.startsWith("private/");
  if (accountRoute || target.startsWith("admin")) {
    const origin = request.headers.get("origin");
    const expected = process.env.BIS_ORIGIN ?? "http://localhost:3000";
    if (request.method === "POST" && (accountRoute || secure) && origin !== expected)
      return new Response(null, { status: 403 });
    const token = request.cookies.get(name)?.value;
    if (token) headers.set("x-case-token", token);
  }
  if (target.startsWith("admin"))
    headers.set("authorization", "Bearer " + (request.headers.get("x-bis-role-key") ?? ""));
  let body: string | undefined;
  if (request.method === "POST") {
    if (request.headers.get("content-type")?.split(";")[0] !== "application/json")
      return new Response(null, { status: 415 });
    const reader = request.body?.getReader();
    if (!reader) return new Response(null, { status: 400 });
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 8192) {
        await reader.cancel();
        return new Response(null, { status: 413 });
      }
      chunks.push(value);
    }
    body = Buffer.concat(chunks).toString("utf8");
    headers.set("content-type", "application/json");
  }
  try {
    const response = await fetch(url, {
      method: request.method,
      headers,
      body,
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    const diagnostic: Record<string, string> = {};
    for (const name of [
      "x-request-id",
      "retry-after",
      "ratelimit-limit",
      "ratelimit-remaining",
      "ratelimit",
    ]) {
      const value = response.headers.get(name);
      if (value) diagnostic[name] = value;
    }
    const token = response.headers.get("x-session-token");
    const setCookie = target === "private/finish" && response.ok && !!token;
    const clearCookie = target === "private/logout" || (target === "private/close" && response.ok);
    return new Response(response.body, {
      status: response.status,
      headers: {
        "content-type": response.headers.get("content-type") ?? "application/json",
        "cache-control": "no-store",
        ...diagnostic,
        ...(setCookie || clearCookie
          ? {
              "Set-Cookie":
                name +
                "=" +
                (setCookie ? token : "") +
                "; HttpOnly; Path=/; SameSite=Strict; Max-Age=" +
                (setCookie ? 1800 : 0) +
                (secure ? "; Secure" : ""),
            }
          : {}),
      },
    });
  } catch {
    return Response.json({ error: "Service unavailable" }, { status: 503 });
  }
}
export { proxy as GET, proxy as POST };
