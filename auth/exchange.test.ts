import { expect, test } from "bun:test";
import { handle } from "./exchange";

const env = { GITHUB_CLIENT_ID: "id", GITHUB_CLIENT_SECRET: "s", ALLOWED_ORIGINS: "http://localhost:4321, https://desk.example" };
const req = (method: string, origin: string | null, body?: string) =>
  new Request("http://x/", { method, headers: origin ? { Origin: origin, "Content-Type": "application/json" } : {}, ...(body ? { body } : {}) });

test("an origin not listed, or none, is refused and gets no CORS header", async () => {
  for (const o of ["https://evil.example", null]) {
    const r = await handle(req("POST", o, '{"code":"c"}'), env);
    expect(r.status).toBe(403);
    expect(r.headers.get("Access-Control-Allow-Origin")).toBeNull();
  }
});
test("a listed origin gets its preflight, naming that origin alone", async () => {
  const r = await handle(req("OPTIONS", "https://desk.example"), env);
  expect(r.status).toBe(204);
  expect(r.headers.get("Access-Control-Allow-Origin")).toBe("https://desk.example");
});
test("no code and no refresh token, or a body that is not JSON, is a 400 before GitHub is asked", async () => {
  expect((await handle(req("POST", "http://localhost:4321", "{}"), env)).status).toBe(400);
  expect((await handle(req("POST", "http://localhost:4321", "not json"), env)).status).toBe(400);
});
test("an exchange missing its secret says so, never asks GitHub", async () => {
  const r = await handle(req("POST", "http://localhost:4321", '{"code":"c"}'), { ...env, GITHUB_CLIENT_SECRET: "" });
  expect(r.status).toBe(500);
});
test("only POST", async () => {
  expect((await handle(req("GET", "http://localhost:4321"), env)).status).toBe(405);
});
