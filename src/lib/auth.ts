/**
 * "Sign in with GitHub" through the organisation's GitHub App (docs/DECISIONS.md D6): the page sends the person to
 * GitHub, GitHub sends them back with a one-time code, and the exchange (auth/exchange.ts) swaps it for their token.
 * The token is the person's own, limited to what the App may do (the desk's issues and contents, read) and to what
 * they may see; it expires after hours and is renewed with its refresh token. Built in only when both settings are
 * given at build time; otherwise the page offers the pasted token alone.
 */

const CLIENT_ID = (import.meta.env["PUBLIC_GITHUB_CLIENT_ID"] as string | undefined) ?? "";
const EXCHANGE = (import.meta.env["PUBLIC_AUTH_URL"] as string | undefined) ?? "";
const KEY_STATE = "fancy-desk:oauth-state";
const KEY_SESSION = "fancy-desk:session";

export const loginOffered = CLIENT_ID !== "" && EXCHANGE !== "";

interface Session {
  token: string;
  refresh: string | null;
  /** Milliseconds since the epoch, or null when the token does not expire. */
  expires: number | null;
}

function save(out: { access_token: string; refresh_token: string | null; expires_in: number | null }): string {
  const s: Session = {
    token: out.access_token,
    refresh: out.refresh_token,
    expires: out.expires_in === null ? null : Date.now() + out.expires_in * 1000,
  };
  localStorage.setItem(KEY_SESSION, JSON.stringify(s));
  return s.token;
}

async function exchange(body: Record<string, string>): Promise<string> {
  let res: Response;
  try {
    res = await fetch(EXCHANGE, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error(`the token exchange at ${EXCHANGE} did not answer (locally: is \`bun run auth\` running?)`);
  }
  const out = (await res.json()) as { access_token?: string; error?: string; refresh_token?: string | null; expires_in?: number | null };
  if (!res.ok || typeof out.access_token !== "string") {
    throw new Error(out.error ?? `the token exchange answered HTTP ${res.status}`);
  }
  return save({ access_token: out.access_token, refresh_token: out.refresh_token ?? null, expires_in: out.expires_in ?? null });
}

/** Sends the person to GitHub; they come back to this page with ?code and ?state. */
export function startLogin(): void {
  const state = crypto.randomUUID();
  sessionStorage.setItem(KEY_STATE, state);
  const back = location.origin + location.pathname;
  const url = new URL("https://github.com/login/oauth/authorize");
  url.searchParams.set("client_id", CLIENT_ID);
  // Only on a local run is the return address named. Live, GitHub returns to the App's own callback URL: naming it
  // was refused ("redirect_uri is not associated") though the App lists it (2026-12-14, desk.glucosedao.org), while
  // the same App returned there when no address was named.
  if (location.hostname === "localhost" || location.hostname === "127.0.0.1") url.searchParams.set("redirect_uri", back);
  url.searchParams.set("state", state);
  location.assign(url.toString());
}

/**
 * On the way back from GitHub: the code swapped for a token, the URL cleaned. Returns the token, or null when
 * this page load is no return from GitHub. A state that does not match the one this tab sent is refused.
 */
export async function finishLogin(): Promise<string | null> {
  const params = new URLSearchParams(location.search);
  const code = params.get("code");
  if (code === null) return null;
  const state = params.get("state");
  const sent = sessionStorage.getItem(KEY_STATE);
  sessionStorage.removeItem(KEY_STATE);
  history.replaceState(null, "", location.pathname + location.hash);
  if (sent === null || state !== sent) throw new Error("the reply from GitHub was not for this tab, so it was refused; sign in again from here");
  return exchange({ code });
}

/** The signed-in token, renewed first when it expires within a minute; null when there is none. */
export async function currentToken(): Promise<string | null> {
  const raw = localStorage.getItem(KEY_SESSION);
  if (raw === null) return null;
  const s = JSON.parse(raw) as Session;
  if (s.expires !== null && s.expires - Date.now() < 60_000) {
    if (s.refresh === null) {
      localStorage.removeItem(KEY_SESSION);
      return null;
    }
    try {
      return await exchange({ refresh_token: s.refresh });
    } catch {
      localStorage.removeItem(KEY_SESSION);
      return null;
    }
  }
  return s.token;
}

export function forgetSession(): void {
  localStorage.removeItem(KEY_SESSION);
}
