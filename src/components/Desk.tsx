import { createMemo, createResource, createSignal, For, type JSX, onCleanup, onMount, Show } from "solid-js";
import {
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
import { deskFile, GitHubError, openIssues, whoAmI } from "~/lib/github";
import { parseHash, type Route, toHash } from "~/lib/route";

const KEY_TOKEN = "fancy-desk:token";
const KEY_DESK = "fancy-desk:desk";
/** A desk to open by default, set at build time; the person may still name another. */
const DEFAULT_DESK = (import.meta.env["PUBLIC_DESK"] as string | undefined) ?? "";

interface Loaded {
  login: string;
  projects: Project[];
  all: Question[];
  epics: number;
  orderSet: boolean;
  reposKnown: boolean;
  at: Date;
}

async function load(src: { token: string; desk: string }): Promise<Loaded> {
  const [login, issues, reposText, orderText] = await Promise.all([
    whoAmI(src.token),
    openIssues(src.token, src.desk),
    deskFile(src.token, src.desk, "repos.toml"),
    deskFile(src.token, src.desk, "order.toml"),
  ]);
  const questions = issues.map(toQuestion).filter((q): q is Question => q !== null);
  const repos = reposText === null ? [] : parseReposToml(reposText);
  const order = orderText === null ? [] : parseOrderToml(orderText, new Set(repos.map((r) => r.id)));
  const projects = groupProjects(questions, repos, order);
  const all = projects.flatMap((p) => p.questions);
  all.sort(byInterimOrder);
  return {
    login,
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

function ago(iso: string): string {
  const days = Math.floor((Date.now() - Date.parse(iso)) / 86_400_000);
  if (days < 1) return "today";
  if (days === 1) return "1 day";
  if (days < 60) return `${days} days`;
  return `${Math.floor(days / 30)} months`;
}

function Card(props: { q: Question; showRepo: boolean; link: (patch: Partial<Route>) => string }) {
  const [open, setOpen] = createSignal(false);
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
  // The whole card unfolds the question, except its links and buttons, which keep their own jobs.
  const onCard = (e: MouseEvent) => {
    if (hasBody() && !(e.target as HTMLElement).closest("a, button") && window.getSelection()?.isCollapsed !== false) {
      setOpen(!open());
    }
  };
  return (
    <article class="card" classList={{ s1: props.q.severity === 1, folds: hasBody() }} onClick={onCard}>
      <header>
        <Show
          when={props.q.severity !== null}
          fallback={<span class="sev" data-sev="?">S?</span>}
        >
          <a class="sev" data-sev={props.q.severity} href={props.link({ sev: props.q.severity })} title={`only S${props.q.severity} questions`}>
            S{props.q.severity}
          </a>
        </Show>
        <a class="title" href={props.q.url} target="_blank" rel="noopener">
          {props.q.title}
        </a>
      </header>
      <div class="meta">
        <span>#{props.q.number}</span>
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
        <span>{props.q.comments} comments</span>
      </div>
      <Show when={hasBody()}>
        <button class="more" onClick={() => setOpen(!open())}>
          {open() ? "Hide the question" : "Read the question"}
        </button>
        <Show when={open()}>
          <pre class="body">{props.q.body}</pre>
        </Show>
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

  return (
    <Show
      when={src() !== null}
      fallback={<SignIn onDone={signIn} error={authError() ?? undefined} />}
    >
      <div class="desk">
        <aside class="projects">
          <a class="proj" classList={{ on: route().project === null }} href="#/">
            <span>All</span>
            <span class="count">{loaded()?.all.length ?? "…"}</span>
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
            <h1>{project()?.id ?? "All projects"}</h1>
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
          <Show when={seats().length > 0}>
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
          <p class="caveat">
            Ordered by severity, then the oldest first: not yet the kit's priority order, which comes with the port of
            the desk's reading.
            <Show when={loaded() && !loaded()!.orderSet}> No project order is set on the desk.</Show>
            <Show when={loaded() && !loaded()!.reposKnown}> The desk has no repos.toml this token can read.</Show>
            <Show when={(loaded()?.epics ?? 0) > 0}> {loaded()!.epics} open epics are not listed.</Show>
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
              {(q) => <Card q={q} showRepo={project() === null} link={link} />}
            </For>
          </section>
        </main>
      </div>
    </Show>
  );
}
