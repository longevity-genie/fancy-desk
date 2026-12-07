import { createEffect, createMemo, createResource, createSignal, For, type JSX, onCleanup, onMount, Show } from "solid-js";
import {
  asAnswer,
  soften,
  hygiene,
  seatSummary,
  byInterimOrder,
  groupProjects,
  MISFILED,
  parseOrderToml,
  parseReposToml,
  toQuestion,
  type Project,
  type Question,
} from "~/lib/desk";
import { currentToken, finishLogin, forgetSession, loginOffered, startLogin } from "~/lib/auth";
import { deskFile, GitHubError, issueComments, openIssues, postComment, type RawComment, whoAmI } from "~/lib/github";
import { renderMarkdown } from "~/lib/markdown";
import { buildExport, type Option } from "~/lib/kit/export";
import { githubSource } from "~/lib/kit/github-source";
import { HOME, parseHash, type Route, toHash } from "~/lib/route";

const KEY_TOKEN = "fancy-desk:token";
const KEY_DESK = "fancy-desk:desk";
const KEY_SEEN = "fancy-desk:seen";
const KEY_STALE = "fancy-desk:stale-days";
/** A desk to open by default, set at build time; the person may still name another. */
const DEFAULT_DESK = (import.meta.env["PUBLIC_DESK"] as string | undefined) ?? "";

/** One question as the kit reads it (src/lib/kit/, docs/KIT_PORT.md): its state, its priority, its options. */
interface KitView {
  bucket: string;
  category: string;
  problem: string;
  priority: { p: number; urgency: number; set: string | null; position: number | null } | null;
  options: Option[];
  default: string;
  answerForm: string;
  /** its place in the kit's whole list: the queue first, then the other states */
  index: number;
}

/** The kit's reading of the desk, or why it could not be made. */
interface KitReading {
  views: Map<number, KitView>;
  formula: string;
  /** the desk's owner (person.toml), whose answers alone take the A: mark; null when unknown */
  owner: string | null;
  /** the kit's exit status: 1 when a question is unfinished, misfiled or unranked */
  status: number;
  unknown: string | null;
}

async function readKit(token: string, desk: string): Promise<KitReading> {
  try {
    const { doc, status } = await buildExport(githubSource(token, desk), Date.now());
    if ("unknown" in doc) return { views: new Map(), formula: "", owner: null, status, unknown: String(doc["unknown"]) };
    const qs = doc["questions"] as Record<string, unknown>[];
    const views = new Map<number, KitView>(
      qs.map((q, index) => [
        q["number"] as number,
        {
          bucket: q["bucket"] as string,
          category: q["category"] as string,
          problem: q["problem"] as string,
          priority: q["priority"] as KitView["priority"],
          options: q["options"] as Option[],
          default: q["default"] as string,
          answerForm: q["answer_form"] as string,
          index,
        },
      ]),
    );
    const facts = doc["desk"] as Record<string, unknown>;
    return { views, formula: facts["formula"] as string, owner: (facts["owner"] as string) || null, status, unknown: null };
  } catch (e) {
    return { views: new Map(), formula: "", owner: null, status: 3, unknown: (e as Error).message };
  }
}

/** The kit's order where it read a question; the interim order after it, for what it did not (it lists no epic). */
function byKit(kit: KitReading) {
  return (a: Question, b: Question) => {
    const x = kit.views.get(a.number)?.index;
    const y = kit.views.get(b.number)?.index;
    if (x !== undefined && y !== undefined) return x - y;
    if (x !== undefined) return -1;
    if (y !== undefined) return 1;
    return byInterimOrder(a, b);
  };
}

const STATE_NAMES: Record<string, string> = {
  unfinished: "unfinished: needs its asker",
  "with its asker": "with its asker",
  "your move": "your move",
  settling: "answered, settling",
  notice: "answered by another, in your objection window",
  contested: "contested",
  conflict: "conflict",
  withdrawn: "withdrawn",
};

interface Loaded {
  login: string;
  kit: KitReading;
  projects: Project[];
  all: Question[];
  epics: number;
  orderSet: boolean;
  reposKnown: boolean;
  /** The repo ids repos.toml registers; null when the desk has no readable repos.toml (unknown, not empty). */
  registered: Set<string> | null;
  at: Date;
}

async function load(src: { token: string; desk: string }): Promise<Loaded> {
  const [login, issues, reposText, orderText, kit] = await Promise.all([
    whoAmI(src.token),
    openIssues(src.token, src.desk),
    deskFile(src.token, src.desk, "repos.toml"),
    deskFile(src.token, src.desk, "order.toml"),
    readKit(src.token, src.desk),
  ]);
  const questions = issues.map(toQuestion).filter((q): q is Question => q !== null);
  const repos = reposText === null ? [] : parseReposToml(reposText);
  const order = orderText === null ? [] : parseOrderToml(orderText, new Set(repos.map((r) => r.id)));
  const registered = reposText === null ? null : new Set(repos.filter((r) => !r.desk).map((r) => r.id));
  const projects = groupProjects(questions, repos, order);
  const kitOrder = byKit(kit);
  for (const p of projects) p.questions.sort(kitOrder);
  const all = projects.flatMap((p) => p.questions);
  all.sort(kitOrder);
  return {
    login,
    kit,
    registered,
    projects,
    all,
    epics: projects.reduce((n, p) => n + p.epics, 0),
    orderSet: order.length > 0,
    reposKnown: reposText !== null,
    at: new Date(),
  };
}

/** The view in the URL's hash, so a project's page has a link of its own: #/p/<id>, with ?seat=<seat>. */
const readHash = (): Route => parseHash(location.hash);

const daysOld = (iso: string): number => Math.floor((Date.now() - Date.parse(iso)) / 86_400_000);

function ago(iso: string): string {
  const days = Math.floor((Date.now() - Date.parse(iso)) / 86_400_000);
  if (days < 1) return "today";
  if (days === 1) return "1 day";
  if (days < 60) return `${days} days`;
  return `${Math.floor(days / 30)} months`;
}

/** The reply box of an unfolded card: Answer posts in the form the kit reads as this person's answer (asAnswer), Comment as written; both with bold keys softened. */
function Reply(props: { send: (text: string, answer: boolean) => Promise<void>; options: Option[]; perItem: boolean }) {
  const [text, setText] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [err, setErr] = createSignal<unknown>(null);
  const send = async (answer: boolean) => {
    const t = text().trim();
    if (t === "" || busy()) return;
    setBusy(true);
    setErr(null);
    try {
      await props.send(t, answer);
      setText("");
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div class="reply">
      <Show when={props.options.length > 0}>
        <div class="options">
          <span>{props.perItem ? "Items (a word for each):" : "Options:"}</span>
          <For each={props.options}>
            {(o) => (
              <button
                type="button"
                class="option"
                title={o.text}
                onClick={() =>
                  setText(props.perItem ? `${text()}${text().trim() ? "\n" : ""}${o.n}: ` : `${o.n}`)
                }
              >
                {o.n}. {o.text.replace(/\*\*/g, "").slice(0, 60)}
                {o.text.length > 60 ? "…" : ""}
              </button>
            )}
          </For>
        </div>
      </Show>
      <textarea
        rows="3"
        placeholder="Reply as yourself; Answer marks it as your answer the way the kit reads it"
        value={text()}
        onInput={(e) => setText(e.currentTarget.value)}
      />
      <Show when={err() !== null}>
        <ErrorBox title="The reply was not posted" error={err()} />
      </Show>
      <div class="actions">
        <button disabled={busy() || text().trim() === ""} onClick={() => void send(true)}>
          {busy() ? "Posting…" : "Answer"}
        </button>
        <button class="secondary" disabled={busy() || text().trim() === ""} onClick={() => void send(false)}>
          Comment
        </button>
      </div>
    </div>
  );
}

function Card(props: {
  q: Question;
  kit: KitView | undefined;
  /** the signed-in login and the desk's owner: an answer's form depends on whether they are one person */
  login: string;
  owner: string | null;
  showRepo: boolean;
  isNew: boolean;
  staleDays: number;
  focused: boolean;
  link: (patch: Partial<Route>) => string;
  fetchComments: (issue: number) => Promise<RawComment[]>;
  post: (issue: number, body: string) => Promise<void>;
}) {
  const [open, setOpen] = createSignal(false);
  let el!: HTMLElement;
  // The focused card scrolls into view and takes the keys that act on one question (j/k walk, in the parent).
  createEffect(() => {
    if (!props.focused) return;
    el.scrollIntoView({ block: "nearest" });
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).matches("input, textarea")) {
        if (e.key === "Escape") (e.target as HTMLElement).blur();
        return;
      }
      if (e.key === "o" || e.key === "Enter") setOpen(!open());
      else if (e.key === "Escape") setOpen(false);
      else if (e.key === "x") window.open(props.q.url, "_blank", "noopener");
      else if (e.key === "a") {
        setOpen(true);
        queueMicrotask(() => el.querySelector("textarea")?.focus());
      } else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    onCleanup(() => window.removeEventListener("keydown", onKey));
  });
  const [posted, setPosted] = createSignal(0);
  const [thread, { refetch: rereadThread }] = createResource(
    () => (open() && (props.q.comments > 0 || posted() > 0) ? props.q.number : false),
    (issue) => props.fetchComments(issue),
  );
  const send = async (text: string, answer: boolean) => {
    await props.post(props.q.number, answer ? asAnswer(text, props.login, props.owner) : soften(text));
    setPosted(posted() + 1);
    void rereadThread();
  };
  const hasBody = () => props.q.body.trim() !== "";
  /** The labels no chip of its own shows: a second seat: or tag:, and every plain one. */
  const extra = () => {
    const q = props.q;
    const used = new Set<string>();
    if (q.repo !== null) used.add(`repo:${q.repo}`);
    if (q.seat !== null) used.add(`seat:${q.seat}`);
    if (q.tag !== null) used.add(`tag:${q.tag}`);
    if (q.severity !== null) used.add(`S${q.severity}`);
    return q.labels.filter((l) => !used.has(l));
  };
  // The whole card unfolds the question, except its links, buttons and reply box, which keep their own jobs.
  const onCard = (e: MouseEvent) => {
    if (!(e.target as HTMLElement).closest("a, button, textarea, .reply") && window.getSelection()?.isCollapsed !== false) {
      setOpen(!open());
    }
  };
  return (
    <article ref={el} class="card folds" data-sev={props.q.severity ?? "?"} classList={{ focus: props.focused }} onClick={onCard}>
      <header>
        <Show
          when={props.q.severity !== null}
          fallback={<span class="sev" data-sev="?">S?</span>}
        >
          <a class="sev" data-sev={props.q.severity} href={props.link({ sev: props.q.severity })} title={`only S${props.q.severity} questions`}>
            S{props.q.severity}
          </a>
        </Show>
        <span class="title">{props.q.title}</span>
        <a class="gh" href={props.q.url} target="_blank" rel="noopener" title="open on GitHub" aria-label="open on GitHub">
          <svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true">
            <path
              fill="currentColor"
              d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"
            />
          </svg>
        </a>
      </header>
      <div class="meta">
        <Show when={props.isNew}>
          <span class="chip new">new</span>
        </Show>
        <span>#{props.q.number}</span>
        <Show when={props.kit?.priority}>
          {(pr) => (
            <span
              class="chip prio"
              title={`today's P${pr().p}, urgency ${pr().urgency}${pr().set ? `; set: ${pr().set}` : ""}${pr().position ? `; #${pr().position} in the kit's queue` : ""}`}
            >
              P{pr().p}
              <Show when={pr().position}>{(n) => <> · #{n()}</>}</Show>
            </span>
          )}
        </Show>
        <Show when={props.kit && props.kit.bucket !== "waiting"}>
          <span class="chip state" data-state={props.kit!.bucket} title={props.kit!.problem || undefined}>
            {STATE_NAMES[props.kit!.bucket] ?? props.kit!.bucket}
            <Show when={props.kit!.problem}>: {props.kit!.problem}</Show>
          </span>
        </Show>
        <Show when={props.showRepo}>
          <a class="chip" href={`#/p/${encodeURIComponent(props.q.repo ?? MISFILED)}`}>
            {props.q.repo ?? MISFILED}
          </a>
        </Show>
        <Show when={props.q.seat}>
          {(seat) => (
            <a class="chip seat" href={props.link({ seat: seat() })} title={`only ${seat()} questions`}>
              {seat()}
            </a>
          )}
        </Show>
        <Show when={props.q.tag}>
          {(tag) => (
            <a class="chip tag" href={props.link({ label: `tag:${tag()}` })} title={`only tag:${tag()} questions`}>
              {tag()}
            </a>
          )}
        </Show>
        <For each={extra()}>
          {(l) => (
            <a class="chip lbl" href={props.link({ label: l })} title={`only ${l} questions`}>
              {l}
            </a>
          )}
        </For>
        <span title={props.q.created}>asked {ago(props.q.created)} ago</span>
        <Show when={daysOld(props.q.created) >= props.staleDays}>
          <span class="chip stale" title={`waiting longer than ${props.staleDays} days`}>
            stale: {daysOld(props.q.created)}d
          </span>
        </Show>
        <span>{props.q.comments} comments</span>
      </div>
      <button class="more" onClick={() => setOpen(!open())}>
        {open() ? "Fold" : hasBody() ? "Read the question" : "Comments and reply"}
      </button>
      <Show when={open()}>
        <Show when={hasBody()}>
          <div class="body md" innerHTML={renderMarkdown(props.q.body)} />
        </Show>
        <Show when={props.kit?.default}>
          {(d) => (
            <p class="default">
              <strong>Default:</strong> {d()}
            </p>
          )}
        </Show>
        <Show when={thread.loading}>
          <p class="loading">Reading the comments…</p>
        </Show>
        <Show when={thread.error}>
          <ErrorBox title="Could not read the comments" error={thread.error} />
        </Show>
        <For each={thread() ?? []}>
          {(c) => (
            <div class="comment" classList={{ answer: /^a:\s/i.test(c.body ?? "") }}>
              <div class="chead">
                <strong>{c.user?.login ?? "(deleted account)"}</strong> · {ago(c.created_at)} ago
              </div>
              <div class="body md" innerHTML={renderMarkdown(c.body ?? "")} />
            </div>
          )}
        </For>
        <Reply send={send} options={props.kit?.options ?? []} perItem={props.kit?.answerForm === "items"} />
      </Show>
    </article>
  );
}

/** Every failure the page shows: a red panel of its own, what failed as its title, the reason, the path it concerned. */
function ErrorBox(props: { title: string; error: unknown; children?: JSX.Element }) {
  const e = () => props.error;
  const why = () => (e() instanceof GitHubError ? (e() as GitHubError).why : e() instanceof Error ? (e() as Error).message : String(e()));
  const path = () => (e() instanceof GitHubError ? (e() as GitHubError).path : "");
  return (
    <div class="errorbox" role="alert">
      <strong>{props.title}</strong>
      <p>{why()}</p>
      <Show when={path()}>
        <code>{path()}</code>
      </Show>
      <Show when={props.children}>
        <div class="actions">{props.children}</div>
      </Show>
    </div>
  );
}

function SignIn(props: { onDone: (desk: string, token: string) => void; error?: string | undefined }) {
  let desk!: HTMLInputElement;
  let token!: HTMLInputElement;
  const [paste, setPaste] = createSignal(!loginOffered);
  const deskValue = () => desk.value.trim();
  return (
    <form
      class="signin"
      onSubmit={(e) => {
        e.preventDefault();
        if (!desk.reportValidity()) return;
        if (!paste()) {
          localStorage.setItem(KEY_DESK, deskValue());
          startLogin();
          return;
        }
        props.onDone(deskValue(), token.value.trim());
      }}
    >
      <h1>Your desk</h1>
      <p>
        The page reads the desk as you, from this browser straight to GitHub; nothing goes anywhere else, and you see
        only what your GitHub account may see.
      </p>
      <label>
        Desk repository (owner/name)
        <input ref={desk} required pattern="[\w.-]+/[\w.-]+" value={localStorage.getItem(KEY_DESK) ?? DEFAULT_DESK} />
      </label>
      <Show when={paste()}>
        <label>
          GitHub token
          <input ref={token} required type="password" autocomplete="off" />
        </label>
      </Show>
      <Show when={props.error}>
        <ErrorBox title="Sign-in did not complete" error={props.error} />
      </Show>
      <button type="submit">{paste() ? "Open the desk" : "Sign in with GitHub"}</button>
      <Show when={loginOffered}>
        <button type="button" class="link" onClick={() => setPaste(!paste())}>
          {paste() ? "Sign in with GitHub instead" : "Paste a token instead"}
        </button>
      </Show>
    </form>
  );
}

export default function Desk() {
  const [src, setSrc] = createSignal<{ token: string; desk: string } | null>(null);
  const [route, setRoute] = createSignal(readHash());
  const [data, { refetch }] = createResource(src, load);
  // data() re-throws a failed read, which would abort the update that should show the failure; data.error says it.
  const loaded = () => (data.error ? undefined : data());

  const [authError, setAuthError] = createSignal<string | null>(null);
  // The visit before this one, so a question asked since then says "new"; this browser's memory only.
  const [seenBefore] = createSignal<string | null>(localStorage.getItem(KEY_SEEN));
  createEffect(() => {
    if (loaded() !== undefined) localStorage.setItem(KEY_SEEN, new Date().toISOString());
  });
  const isNew = (q: Question) => {
    const before = seenBefore();
    return before !== null && q.created > before;
  };

  // How long a question may wait before it counts as stale: the person's own threshold, this browser's memory.
  const [staleDays, setStaleDays] = createSignal(Math.max(1, Number(localStorage.getItem(KEY_STALE)) || 7));
  createEffect(() => localStorage.setItem(KEY_STALE, String(staleDays())));

  const [focus, setFocus] = createSignal(-1);
  onMount(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).matches("input, textarea")) return;
      if (route().view !== "all") return;
      if (e.key === "j") setFocus(Math.min(focus() + 1, shown().length - 1));
      else if (e.key === "k") setFocus(Math.max(focus() - 1, 0));
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    onCleanup(() => window.removeEventListener("keydown", onKey));
  });
  createEffect(() => {
    void shown();
    setFocus(-1);
  });

  onMount(async () => {
    const onHash = () => setRoute(readHash());
    window.addEventListener("hashchange", onHash);
    onCleanup(() => window.removeEventListener("hashchange", onHash));
    const desk = localStorage.getItem(KEY_DESK);
    try {
      const signedIn = (await finishLogin()) ?? (await currentToken());
      const token = signedIn ?? localStorage.getItem(KEY_TOKEN);
      if (token && desk) setSrc({ token, desk });
    } catch (e) {
      setAuthError((e as Error).message);
    }
  });

  const signIn = (desk: string, token: string) => {
    localStorage.setItem(KEY_DESK, desk);
    localStorage.setItem(KEY_TOKEN, token);
    setSrc({ token, desk });
  };
  const signOut = () => {
    localStorage.removeItem(KEY_TOKEN);
    forgetSession();
    setSrc(null);
  };

  const project = createMemo(() => {
    const id = route().project;
    return id === null ? null : (loaded()?.projects.find((p) => p.id === id) ?? null);
  });
  // The seats offered as filters: the project's own, or on the All view every seat that holds an open question.
  const seats = createMemo(() => {
    const p = project();
    if (p) return p.seats;
    const d = loaded();
    if (!d) return [];
    return [...new Set(d.all.map((q) => q.seat).filter((s): s is string => s !== null))].sort();
  });
  /** The current route with a change: the address every filter chip links to. */
  const link = (patch: Partial<Route>) => toHash({ ...route(), ...patch });
  const shown = createMemo(() => {
    const d = loaded();
    if (!d) return [];
    const p = project();
    let list = p ? p.questions : d.all;
    const r = route();
    if (r.seat !== null) list = list.filter((q) => q.seat === r.seat);
    if (r.sev !== null) list = list.filter((q) => q.severity === r.sev);
    if (r.label !== null) list = list.filter((q) => q.labels.includes(r.label as string));
    return list;
  });
  // After shown on purpose: a memo runs at creation, and before shown exists it would die in the dark (it did).
  const fresh = createMemo(() => shown().filter(isNew).length);

  return (
    <Show
      when={src() !== null}
      fallback={<SignIn onDone={signIn} error={authError() ?? undefined} />}
    >
      <div class="desk">
        <aside class="projects">
          <a class="proj" classList={{ on: route().view === "all" && route().project === null }} href="#/">
            <span>All</span>
            <span class="count">{loaded()?.all.length ?? "…"}</span>
          </a>
          <a class="proj" classList={{ on: route().view === "seats" }} href="#/seats">
            <span>Seats</span>
          </a>
          <a class="proj" classList={{ on: route().view === "health" }} href="#/health">
            <span>Health</span>
          </a>
          <For each={loaded()?.projects ?? []}>
            {(p) => (
              <a
                class="proj"
                classList={{ on: route().project === p.id, empty: p.questions.length === 0 }}
                href={`#/p/${encodeURIComponent(p.id)}`}
                title={p.note ?? ""}
              >
                <span>
                  <Show when={p.questions.some((q) => q.severity === 1)}>
                    <i class="dot" title="an S1 question waits" />
                  </Show>
                  {p.id}
                </span>
                <span class="count">{p.questions.length}</span>
              </a>
            )}
          </For>
        </aside>
        <main>
          <div class="bar">
            <h1>{project()?.id ?? (route().view === "seats" ? "Seats" : route().view === "health" ? "Health" : "All projects")}</h1>
            <span class="keys" title="keyboard">j/k move · enter unfold · a answer · x GitHub</span>
            <span class="who">
              {src()?.desk} · as {loaded()?.login ?? "…"} ·{" "}
              <button class="link" onClick={() => refetch()}>
                refresh
              </button>{" "}
              ·{" "}
              <button class="link" onClick={signOut}>
                sign out
              </button>
            </span>
          </div>
          <Show when={project()?.note}>{(note) => <p class="note">{note()}</p>}</Show>
          <Show when={route().view === "all" && seats().length > 0}>
            <nav class="seats">
              <a classList={{ on: route().seat === null }} href={link({ seat: null })}>
                every seat
              </a>
              <For each={seats()}>
                {(s) => (
                  <a classList={{ on: route().seat === s }} href={link({ seat: s })}>
                    {s}
                  </a>
                )}
              </For>
            </nav>
          </Show>
          <Show when={route().sev !== null || route().label !== null}>
            <nav class="seats filters">
              <span>only</span>
              <Show when={route().sev !== null}>
                <a class="on" href={link({ sev: null })} title="drop this filter">
                  S{route().sev} ✕
                </a>
              </Show>
              <Show when={route().label !== null}>
                <a class="on" href={link({ label: null })} title="drop this filter">
                  {route().label} ✕
                </a>
              </Show>
            </nav>
          </Show>
          <Show when={route().view === "seats" && loaded()}>
            {(d) => (
              <>
                <p class="caveat">Every seat with an open question, the longest-waiting first: which answer frees the most.</p>
                <div class="tablewrap">
                  <table>
                    <thead>
                      <tr>
                        <th>seat</th>
                        <th>waiting</th>
                        <th>worst</th>
                        <th>stale</th>
                        <th>oldest</th>
                      </tr>
                    </thead>
                    <tbody>
                      <For each={seatSummary(d().all)}>
                        {(r) => (
                          <tr>
                            <td>
                              <a class="chip seat" href={toHash({ ...HOME, seat: r.seat })}>
                                {r.seat}
                              </a>
                            </td>
                            <td>{r.count}</td>
                            <td>
                              <Show when={r.worst !== null} fallback={<span class="sev" data-sev="?">S?</span>}>
                                <span class="sev" data-sev={r.worst}>S{r.worst}</span>
                              </Show>
                            </td>
                            <td>{d().all.filter((q) => q.seat === r.seat && daysOld(q.created) >= staleDays()).length}</td>
                            <td title={r.oldest}>{ago(r.oldest)} ago</td>
                          </tr>
                        )}
                      </For>
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Show>
          <Show when={route().view === "health" && loaded()}>
            {(d) => (
              <>
                <p class="caveat">
                  Questions per project and severity; a cell opens that slice.{" "}
                  <label class="stalecfg">
                    stale after{" "}
                    <input
                      type="number"
                      min="1"
                      value={staleDays()}
                      onInput={(e) => setStaleDays(Math.max(1, Number(e.currentTarget.value) || 7))}
                    />{" "}
                    days
                  </label>
                </p>
                <div class="tablewrap">
                  <table>
                    <thead>
                      <tr>
                        <th>project</th>
                        <th>S1</th>
                        <th>S2</th>
                        <th>S3</th>
                        <th>S4</th>
                        <th>S?</th>
                        <th>stale</th>
                        <th>oldest</th>
                      </tr>
                    </thead>
                    <tbody>
                      <For each={d().projects}>
                        {(p) => (
                          <tr classList={{ empty: p.questions.length === 0 }}>
                            <td>
                              <a href={toHash({ ...HOME, project: p.id })}>{p.id}</a>
                            </td>
                            <For each={[1, 2, 3, 4] as const}>
                              {(sv) => {
                                const n = () => p.questions.filter((q) => q.severity === sv).length;
                                return (
                                  <td>
                                    <Show when={n() > 0} fallback={<span class="zero">·</span>}>
                                      <a class="cell" data-sev={sv} href={toHash({ ...HOME, project: p.id, sev: sv })}>
                                        {n()}
                                      </a>
                                    </Show>
                                  </td>
                                );
                              }}
                            </For>
                            <td>{p.questions.filter((q) => q.severity === null).length || <span class="zero">·</span>}</td>
                            <td>{p.questions.filter((q) => daysOld(q.created) >= staleDays()).length || <span class="zero">·</span>}</td>
                            <td>
                              <Show when={p.questions.length > 0} fallback={<span class="zero">·</span>}>
                                {Math.max(...p.questions.map((q) => daysOld(q.created)))}d
                              </Show>
                            </td>
                          </tr>
                        )}
                      </For>
                    </tbody>
                  </table>
                </div>
                <h2>Hygiene</h2>
                <p class="caveat">Questions the kit would struggle to read, each problem once.</p>
                <Show when={hygiene(d().all, d().registered).length === 0}>
                  <section class="cards">
                    <p>Nothing malformed: every question carries its labels.</p>
                  </section>
                </Show>
                <div class="hygiene">
                  <For each={hygiene(d().all, d().registered)}>
                    {(k) => (
                      <div class="hykind">
                        <strong>{k.kind}</strong> · {k.questions.length}
                        <span class="hylist">
                          <For each={k.questions.slice(0, 8)}>
                            {(q) => (
                              <a href={q.url} target="_blank" rel="noopener" title={q.title}>
                                #{q.number}
                              </a>
                            )}
                          </For>
                          <Show when={k.questions.length > 8}> and {k.questions.length - 8} more</Show>
                        </span>
                      </div>
                    )}
                  </For>
                </div>
              </>
            )}
          </Show>
          <Show when={route().view === "all"}>
          <p class="caveat">
            <Show
              when={loaded() && loaded()!.kit.unknown === null}
              fallback={
                <Show when={loaded()}>
                  <span class="kitunknown">
                    Ordered by severity, then the oldest first: the kit's order is unknown ({loaded()!.kit.unknown}).
                  </span>
                </Show>
              }
            >
              In the kit's order (formula {loaded()!.kit.formula}): unfinished first, then what waits on you, then the
              other states.
            </Show>
            <Show when={fresh() > 0}>
              {" "}
              <span class="freshnote">{fresh()} new since your last look.</span>
            </Show>
            <Show when={loaded() && !loaded()!.orderSet}> No project order is set on the desk.</Show>
            <Show when={loaded() && !loaded()!.reposKnown}> The desk has no repos.toml this token can read.</Show>
            <Show when={(loaded()?.epics ?? 0) > 0}> {loaded()!.epics} open epics are not listed.</Show>{" "}
            <label class="stalecfg">
              stale after{" "}
              <input
                type="number"
                min="1"
                value={staleDays()}
                onInput={(e) => setStaleDays(Math.max(1, Number(e.currentTarget.value) || 7))}
              />{" "}
              days
            </label>
          </p>
          <Show when={data.loading}>
            <p class="loading">Reading the desk…</p>
          </Show>
          <Show when={!data.loading && data.error}>
            <ErrorBox title={`Could not read ${src()?.desk ?? "the desk"}`} error={data.error}>
              <button onClick={() => refetch()}>Try again</button>
              <button class="link" onClick={signOut}>
                sign out
              </button>
            </ErrorBox>
          </Show>
          <Show when={route().project !== null && loaded() && project() === null}>
            <ErrorBox title="No such project" error={`This desk has no project ${route().project}.`} />
          </Show>
          <section class="cards">
            <For each={shown()} fallback={<Show when={loaded()}><p>Nothing open here.</p></Show>}>
              {(q, i) => (
                <Card
                  q={q}
                  kit={loaded()?.kit.views.get(q.number)}
                  login={loaded()?.login ?? ""}
                  owner={loaded()?.kit.owner ?? null}
                  showRepo={project() === null}
                  isNew={isNew(q)}
                  staleDays={staleDays()}
                  focused={focus() === i()}
                  link={link}
                  fetchComments={(issue) => {
                    const s = src();
                    return s === null ? Promise.resolve([]) : issueComments(s.token, s.desk, issue);
                  }}
                  post={(issue, body) => {
                    const s = src();
                    if (s === null) return Promise.reject(new Error("not signed in"));
                    return postComment(s.token, s.desk, issue, body);
                  }}
                />
              )}
            </For>
          </section>
          </Show>
        </main>
      </div>
    </Show>
  );
}
