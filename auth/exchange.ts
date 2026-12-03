/**
 * The one piece of "Sign in with GitHub" a static page cannot do (docs/DECISIONS.md D6): swap the one-time code
 * GitHub hands back for the person's token, which needs the GitHub App's client secret. It keeps nothing: one POST
 * in, one POST to GitHub, the token handed back to the page that asked, and only to the origins allowed.
 *
 * The same file runs as a Cloudflare Worker (`env` holds the settings) and under Bun (`bun auth/exchange.ts`,
 * the settings from the environment):
 *   GITHUB_CLIENT_ID      the GitHub App's client id
 *   GITHUB_CLIENT_SECRET  its client secret (a Worker secret, or an environment variable; never committed)
 *   ALLOWED_ORIGINS       the page origins that may ask, comma-separated (e.g. http://localhost:4321)
 *   PORT                  under Bun only (default 8787)
 */

interface Env {
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  ALLOWED_ORIGINS?: string;
}

const processEnv = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};

function setting(env: Env | undefined, key: keyof Env): string {
  return (env?.[key] ?? processEnv[key] ?? "").trim();
}

function reply(body: unknown, status: number, origin: string | null): Response {
  const headers: Record<string, string> = { "Content-Type": "application/json", Vary: "Origin" };
  if (origin !== null) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Methods"] = "POST, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Content-Type";
  }
  return new Response(JSON.stringify(body), { status, headers });
}

export async function handle(req: Request, env?: Env): Promise<Response> {
  const allowed = setting(env, "ALLOWED_ORIGINS").split(",").map((o) => o.trim()).filter(Boolean);
  const origin = req.headers.get("Origin");
  const ok = origin !== null && allowed.includes(origin) ? origin : null;
  if (ok === null) return reply({ error: "origin not allowed" }, 403, null);
  if (req.method === "OPTIONS") return reply({}, 204, ok);
  if (req.method !== "POST") return reply({ error: "POST only" }, 405, ok);

  const clientId = setting(env, "GITHUB_CLIENT_ID");
  const secret = setting(env, "GITHUB_CLIENT_SECRET");
  if (clientId === "" || secret === "") return reply({ error: "the exchange is not configured" }, 500, ok);

  let code = "";
  let refresh = "";
  try {
    const body = (await req.json()) as { code?: unknown; refresh_token?: unknown };
    code = typeof body.code === "string" ? body.code : "";
    refresh = typeof body.refresh_token === "string" ? body.refresh_token : "";
  } catch {
    return reply({ error: "a JSON body with code or refresh_token" }, 400, ok);
  }
  if (code === "" && refresh === "") return reply({ error: "a JSON body with code or refresh_token" }, 400, ok);

  const params = new URLSearchParams({ client_id: clientId, client_secret: secret });
  if (code !== "") params.set("code", code);
  else {
    params.set("grant_type", "refresh_token");
    params.set("refresh_token", refresh);
  }
  const gh = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json" },
    body: params,
  });
  const out = (await gh.json()) as Record<string, unknown>;
  if (typeof out["access_token"] !== "string") {
    return reply({ error: String(out["error_description"] ?? out["error"] ?? `GitHub said ${gh.status}`) }, 400, ok);
  }
  return reply(
    {
      access_token: out["access_token"],
      expires_in: out["expires_in"] ?? null,
      refresh_token: out["refresh_token"] ?? null,
    },
    200,
    ok,
  );
}

export default {
  port: Number(processEnv["PORT"] ?? 8787),
  fetch: (req: Request, env?: Env) => handle(req, env),
};
