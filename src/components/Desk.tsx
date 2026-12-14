import { createEffect, createMemo, createResource, createSignal, For, type JSX, on, onCleanup, onMount, Show } from "solid-js";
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
  restQuestion,
  sharedReads,
  toQuestion,
  type Project,
  type Question,
} from "~/lib/desk";
import { currentToken, finishLogin, forgetSession, loginOffered, startLogin } from "~/lib/auth";
import {
  addLabels,
  closedIssues,
  closeIssue,
  createIssue,
  deleteComment,
  deskFile,
  GitHubError,
  issueComments,
  postComment,
  type RawComment,
  removeLabel,
  thumbsUp,
  whoAmI,
} from "~/lib/github";
import { type InboxWrite, sendInbox, star } from "~/lib/inbox-write";
import { chipsLeave, pause, searchLeaves, stampOffered, undoNote, undoTarget } from "~/lib/takeback";
import { CLOSE_REASONS } from "~/lib/kit/stats";
import { CardInbox, DeskInbox, type Leave, Pair, type Standing, type Trial } from "./Inbox";
import { renderMarkdown } from "~/lib/markdown";
import { Actions, type CardAction, Conflict, Move } from "./Panels";
import { StatsPage, type StatsFigures, type StatsRow } from "./Stats";
import { buildStats } from "~/lib/kit/stats";
import { buildExport, type DeskSource, type Option } from "~/lib/kit/export";
import { fetchIssues, githubGraphQL, secretaryOf } from "~/lib/kit/forge";
import { githubSource } from "~/lib/kit/github-source";
import { emptySnapshot, loadSnapshot, recording, replaying, saveSnapshot, type Snapshot } from "~/lib/snapshot";
import { ResearchPage } from "./Research";
import { type Found, type PageLink, Palette, typeWords } from "./Palette";
import { type Mark, readSeen, seenKey, visit } from "~/lib/visits";
import { deskEntry, readEntry, type SourceEntry, spokenAge } from "~/lib/provenance";
import { HOME, parseHash, type Route, toHash } from "~/lib/route";
import {
  BUT_RETRO_DREAM,
  deadlineDays,
  doneRefusal,
  closedRepos,
  epicCount,
  epicKindName,
  epicKinds,
  epicNumber,
  epicsForNumber,
  epicsShown,
  isClosedQuestion,
  type KitEpic,
  type KitQuestion,
  localDate,
  needsYou,
  type NeedEntry,
  nextDay,
  TABS,
  type Tab,
  tabOf,
  whenLocal,
} from "~/lib/views";

const KEY_TOKEN = "fancy-desk:token";
const KEY_DESK = "fancy-desk:desk";
const KEY_STALE = "fancy-desk:stale-days";
const KEY_HIDDEN = "fancy-desk:closed-hidden";
/** A desk to open by default, set at build time; the person may still name another. */
const DEFAULT_DESK = (import.meta.env["PUBLIC_DESK"] as string | undefined) ?? "";

/** One question as the kit reads it (src/lib/kit/, docs/KIT_PORT.md): its state, its priority, its options, its times. */
interface KitView extends KitQuestion {
  problem: string;
  priority: { p: number; urgency: number; set: string | null; position: number | null } | null;
  options: (Option & { default?: string })[];
  default: string;
  answerForm: string;
  /** "no deadline", "due in 2 days", "OVERDUE by a day", as the kit says it */
  due: string;
  /** the written deadline date, or null */
  deadline: string | null;
  /** when its default takes effect in the person's local time, and whether that falls in their quiet hours */
  answerBy: string | null;
  quiet: boolean | null;
  /** the standing "Your move" text, when its last line was posted, and the Done that ended a move */
  move: string | null;
  moveSince: string | null;
  moveDone: { by: string; text: string; at: string } | null;
  conflict: {
    at: string;
    from: string;
    analysis: string;
    options: Option[];
    answers: { by: string; text: string; at: string }[];
  } | null;
  withSecretary: { file: string; url: string | null; kind: string; stuck: string }[];
  /** in bucket notice: whose answer waits out the owner's objection window */
  notice: { by: string; accepted_at: string | null } | null;
  /** its place in the kit's whole list: the queue first, then the other states */
  index: number;
  /** the epic the question names as its parent (the export's `epic`); null when it names none */
  epic: number | null;
}

/** An open epic that blocks something: shown as a label above Blocking's cards, never as a card (7.2). */
interface BlockingEpic {
  number: number;
  url: string;
  title: string;
  kind: string;
  repo: string | null;
}

/** The kit's reading of the desk, or why it could not be made. */
interface KitReading {
  views: Map<number, KitView>;
  formula: string;
  /** the desk's owner (person.toml), whose answers alone take the A: mark; null when unknown */
  owner: string | null;
  /** the desk's time zone, and the person's day in it (the kit's waking_day, else today's local date) */
  tz: string | null;
  today: string | null;
  /** every open blocking question plus each open blocking epic once; null when unknown */
  blockingCount: number | null;
  blockingEpics: BlockingEpic[];
  /** every epic the export lists (open, and closed in the last 14 days), for the Epics page */
  epics: (KitEpic & { url: string; title: string; body: string; seat: string | null })[];
  /** the A/B pairs, one per category at most */
  trials: Trial[];
  /** the project order as the desk has it, and the person's orders still waiting with the secretary, by issue */
  chain: string;
  pendingOrders: { issue: number; from: string | null }[];
  /** the closed questions the owner stamped "seen and content" (their thumbs-up, read back by the export) */
  stamps: Set<number>;
  /** the kit's exit status: 1 when a question is unfinished, misfiled or unranked */
  status: number;
  unknown: string | null;
  /** why the desk's quiet hours could not be read (the export's quiet_unknown); null when they read */
  quietUnknown: string | null;
}

const NO_KIT = {
  views: new Map(),
  formula: "",
  owner: null,
  tz: null,
  today: null,
  blockingCount: null,
  blockingEpics: [],
  epics: [],
  trials: [],
  chain: "",
  pendingOrders: [],
  stamps: new Set<number>(),
  quietUnknown: null,
};

async function readKit(source: DeskSource): Promise<KitReading> {
  try {
    const now = Date.now();
    const { doc, status } = await buildExport(source, now);
    if ("unknown" in doc) return { ...NO_KIT, status, unknown: String(doc["unknown"]) };
    const qs = doc["questions"] as Record<string, unknown>[];
    const views = new Map<number, KitView>(
      qs.map((q, index) => {
        const comments = (q["comments"] as { created: string; reads_as: string }[]) ?? [];
        const moves = comments.filter((c) => c.reads_as === "your move");
        return [
          q["number"] as number,
          {
            number: q["number"] as number,
            bucket: q["bucket"] as string,
            category: q["category"] as string,
            default_at: q["default_at"] as string | null,
            answer_day: q["answer_day"] as string | null,
            move_done: q["move_done"],
            problem: q["problem"] as string,
            priority: q["priority"] as KitView["priority"],
            options: q["options"] as KitView["options"],
            default: q["default"] as string,
            answerForm: q["answer_form"] as string,
            due: q["due"] as string,
            deadline: q["deadline"] as string | null,
            answerBy: q["answer_by"] as string | null,
            quiet: q["default_in_quiet_hours"] as boolean | null,
            move: q["move"] as string | null,
            moveSince: moves.length ? moves[moves.length - 1]!.created : null,
            moveDone: q["move_done"] as KitView["moveDone"],
            conflict: q["conflict"] as KitView["conflict"],
            withSecretary: (q["with_secretary"] as KitView["withSecretary"]) ?? [],
            notice: (q["notice"] as KitView["notice"]) ?? null,
            index,
            epic: (q["epic"] as number | null | undefined) ?? null,
          },
        ];
      }),
    );
    const facts = doc["desk"] as Record<string, unknown>;
    const tz = (facts["timezone"] as string) || (facts["tz"] as string) || null;
    const epics = (doc["epics"] as Record<string, unknown>[]) ?? [];
    return {
      views,
      formula: facts["formula"] as string,
      owner: (facts["owner"] as string) || null,
      tz,
      today: (facts["waking_day"] as string) || (tz ? localDate(now, tz) : null),
      blockingCount: doc["blocking_count"] as number | null,
      blockingEpics: epics
        .filter((e) => e["state"] === "open" && e["blocking"] === true)
        .map((e) => ({
          number: e["number"] as number,
          url: e["url"] as string,
          title: e["title"] as string,
          kind: e["kind"] as string,
          repo: (e["repo"] as string) || null,
        })),
      epics: epics as unknown as KitReading["epics"],
      trials: (doc["trials"] as Trial[]) ?? [],
      chain: (facts["order"] as { chain?: string } | undefined)?.chain ?? "",
      pendingOrders: ((doc["inbox"] as { source: string; kind: string; url: string | null; from: string | null }[]) ?? [])
        .filter((e) => e.source === "forge" && e.kind === "order" && e.url !== null)
        .flatMap((e) => {
          const m = /\/issues\/(\d+)$/.exec(e.url!);
          return m ? [{ issue: Number(m[1]), from: e.from }] : [];
        }),
      stamps: new Set(((doc["stamps"] as { number: number }[]) ?? []).map((s) => s.number)),
      status,
      unknown: null,
      quietUnknown: (facts["quiet_unknown"] as string | null | undefined) || null,
    };
  } catch (e) {
    return { ...NO_KIT, status: 3, unknown: (e as Error).message };
  }
}

/**
 * The owner's `**Done:**` on a move (7.5), posted only after the issue is read again as it stands: a question closed
 * or withdrawn since, or a move ended, taken back or changed, posts nothing and says why; a read that fails posts
 * nothing and says it is unknown whether the move still stands.
 */
async function markDone(src: { token: string; desk: string }, owner: string, issue: number, shown: string, remarks: string) {
  let why: string | null;
  try {
    const [open, blueprints] = await Promise.all([
      fetchIssues(githubGraphQL(src.token), src.desk, "OPEN"),
      deskFile(src.token, src.desk, ".blueprints.toml"),
    ]);
    why = doneRefusal(open.find((i) => i.number === issue), owner, secretaryOf(blueprints), shown);
  } catch (e) {
    throw new Error(`Unknown whether the move still stands (${(e as Error).message}); nothing was posted.`);
  }
  if (why !== null) throw new Error(`Nothing was posted: ${why}.`);
  await postComment(src.token, src.desk, issue, `**Done:**${remarks.trim() ? ` ${soften(remarks.trim())}` : ""}`);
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
  /** The load's desk source, its issues read once per state (sharedReads); the stats read through it too. */
  source: DeskSource;
  kit: KitReading;
  projects: Project[];
  all: Question[];
  epics: number;
  orderSet: boolean;
  reposKnown: boolean;
  /** The repo ids repos.toml registers; null when the desk has no readable repos.toml (unknown, not empty). */
  registered: Set<string> | null;
  /** Every [repo.<id>] of repos.toml, the names a project order may use; null when it cannot be read. */
  repoIds: Set<string> | null;
  at: Date;
}

/**
 * One read of the desk: live, noted as it goes and kept in this browser once whole (D8); or, given FROM, the saved
 * read answered again (replaying), every read it lacks unknown.
 */
async function load(src: { token: string; desk: string }, from: Snapshot | null = null): Promise<Loaded> {
  const snap = from ?? emptySnapshot(src.desk, new Date());
  const base = from ? replaying(from) : recording(githubSource(src.token, src.desk), src.desk, snap);
  const { source, open, prefetch } = sharedReads(base, src.desk);
  prefetch();
  const restFile = async (path: string): Promise<string | null> => {
    if (!from) return deskFile(src.token, src.desk, path).then((v) => (snap.rest[path] = v));
    if (!Object.prototype.hasOwnProperty.call(from.rest, path)) throw new Error(`${path} is not in the saved read of ${from.at}`);
    return from.rest[path]!;
  };
  const who = async (): Promise<string> => {
    if (!from) return whoAmI(src.token).then((l) => (snap.login = l));
    if (from.login === null) throw new Error(`the login is not in the saved read of ${from.at}`);
    return from.login;
  };
  const [login, issues, reposText, orderText, kit] = await Promise.all([
    who(),
    open(),
    restFile("repos.toml"),
    restFile("order.toml"),
    readKit(source),
  ]);
  if (!from) {
    const why = saveSnapshot(localStorage, snap);
    if (why !== null) console.warn(why);
  }
  const questions = issues.map((n) => toQuestion(n, src.desk));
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
    source,
    kit,
    registered,
    repoIds: reposText === null ? null : new Set(repos.map((r) => r.id)),
    projects,
    all,
    epics: projects.reduce((n, p) => n + p.epics, 0),
    orderSet: order.length > 0,
    reposKnown: reposText !== null,
    at: from ? new Date(from.at) : new Date(),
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

/** The page's foot: each source, where from, when read and how long ago, and Partial or Unknown with why (B7). */
function Sources(props: { entries: SourceEntry[] }) {
  const [now, setNow] = createSignal(Date.now());
  const timer = setInterval(() => setNow(Date.now()), 30_000);
  onCleanup(() => clearInterval(timer));
  const utc = (at: string) => `${new Date(at).toISOString().slice(0, 16).replace("T", " ")} UTC`;
  return (
    <Show when={props.entries.length > 0}>
      <footer class="sources" aria-label="Data sources">
        <For each={props.entries}>
          {(e) => (
            <p classList={{ partial: e.state === "Partial", unknown: e.state === "Unknown" }}>
              <strong>{e.name}</strong>: {e.from} ·{" "}
              {e.at === null ? "never read" : <span title={utc(e.at)}>read {spokenAge(e.at, now())} ago</span>}
              <Show when={e.state !== "Current"}>
                {" "}
                · <strong>{e.state}</strong>: {e.why}
              </Show>
            </p>
          )}
        </For>
      </footer>
    </Show>
  );
}

/** The reply box of an unfolded card: Answer posts in the form the kit reads as this person's answer (asAnswer), Comment as written; both with bold keys softened. */
function Reply(props: {
  send: (text: string, answer: boolean) => Promise<void>;
  options: (Option & { default?: string })[];
  perItem: boolean;
  /** on a card of the tab's A/B pair: the star for this question, after its answer (7.2); why not, for anyone else */
  star?: { run: () => Promise<string>; blocked: string | null } | null;
}) {
  const [text, setText] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [err, setErr] = createSignal<unknown>(null);
  const [starSaid, setStarSaid] = createSignal<{ ok: boolean; text: string } | null>(null);
  const send = async (answer: boolean, withStar = false) => {
    const t = text().trim();
    if (t === "" || busy()) return;
    setBusy(true);
    setErr(null);
    setStarSaid(null);
    try {
      await props.send(t, answer);
      setText("");
    } catch (e) {
      setErr(e);
      setBusy(false);
      return;
    }
    if (withStar && props.star) {
      try {
        setStarSaid({ ok: true, text: `Answered; ${await props.star.run()}` });
      } catch (e) {
        setStarSaid({ ok: false, text: `Answered, but the star was not left: ${(e as Error).message}` });
      }
    }
    setBusy(false);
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
                <Show when={o.default}>
                  <span class="optdefault"> · default {o.default}</span>
                </Show>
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
        <Show when={props.star}>
          {(st) => (
            <button
              class="secondary"
              disabled={busy() || text().trim() === "" || st().blocked !== null}
              title={st().blocked ?? "post the answer, then record this question as the more important of the pair"}
              onClick={() => void send(true, true)}
            >
              Answer and record as more important
            </button>
          )}
        </Show>
      </div>
      <Show when={props.star?.blocked}>{(b) => <p class="blocked">More important: {b()}.</p>}</Show>
      <Show when={starSaid()}>{(s) => <p classList={{ sent: s().ok, refused: !s().ok }}>{s().text}</p>}</Show>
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
  mark: Mark;
  staleDays: number;
  focused: boolean;
  link: (patch: Partial<Route>) => string;
  fetchComments: (issue: number) => Promise<RawComment[]>;
  post: (issue: number, body: string) => Promise<void>;
  /** the desk's time zone, for the times the kit gives in UTC */
  tz: string | null;
  /** a line above the card's title: on Deadlines, when its default takes effect */
  lead?: JSX.Element;
  /** unfolded at first: a conflict on its own tab */
  startOpen?: boolean;
  /** the owner's Mark as done, posting **Done:** with any remarks; why it is not offered, for anyone else */
  done: (remarks: string) => Promise<void>;
  doneBlocked: string | null;
  /** the requests that go through the secretary (src/components/Inbox.tsx), and whether the question is closed */
  standing: Standing;
  leave: Leave;
  closed?: boolean;
  /** Undo, Pause and the stamp, as this question and viewer allow (src/lib/takeback.ts) */
  actions?: CardAction[];
  /** on a card of the tab's A/B pair: its star after the answer */
  star?: { run: () => Promise<string>; blocked: string | null } | null;
}) {
  const [open, setOpen] = createSignal(props.startOpen ?? false);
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
    <article ref={el} id={`q-${props.q.number}`} class="card folds" data-sev={props.q.severity ?? "?"} classList={{ focus: props.focused }} onClick={onCard}>
      <Show when={props.lead}>
        <div class="lead">{props.lead}</div>
      </Show>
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
        <Show when={props.mark}>
          {(m) => <span class={`chip ${m()}`}>{m() === "new" ? "New" : "Changed"}</span>}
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
        <Show when={props.kit && props.kit.due && props.kit.due !== "no deadline"}>
          <span class="chip due" classList={{ overdue: props.kit!.due.startsWith("OVERDUE") }} title={props.kit!.deadline ?? undefined}>
            {props.kit!.due}
          </span>
        </Show>
        <Show when={(props.kit?.withSecretary.length ?? 0) > 0}>
          <span class="chip secretary" title={props.kit!.withSecretary.map((w) => `${w.kind}: ${w.file}`).join("\n")}>
            with the secretary
          </span>
        </Show>
        <Show when={!props.closed && daysOld(props.q.created) >= props.staleDays}>
          <span class="chip stale" title={`waiting longer than ${props.staleDays} days`}>
            stale: {daysOld(props.q.created)}d
          </span>
        </Show>
        <span>{props.q.comments} {props.q.comments === 1 ? "comment" : "comments"}</span>
      </div>
      <Show when={props.kit && (props.kit.move !== null || props.kit.moveDone !== null)}>
        <Move kit={props.kit!} done={props.done} blocked={props.doneBlocked} />
      </Show>
      <Actions actions={props.actions ?? []} />
      <For each={(props.kit?.withSecretary ?? []).filter((w) => w.stuck)}>
        {(w) => (
          <p class="stuck">
            <strong>Stuck:</strong> {w.stuck} ({w.kind})
          </p>
        )}
      </For>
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
              <Show when={props.kit!.default_at && props.tz}>
                {" "}
                <span class="stands">(stands {whenLocal(props.kit!.default_at!, props.tz!)} if nobody answers)</span>
              </Show>
            </p>
          )}
        </Show>
        <Show when={props.kit?.conflict}>{(c) => <Conflict conflict={c()} />}</Show>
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
        <Reply
          send={send}
          options={props.kit?.conflict?.options.length ? props.kit.conflict.options : (props.kit?.options ?? [])}
          perItem={props.kit?.answerForm === "items"}
          star={props.star ?? null}
        />
        <CardInbox
          issue={props.q.number}
          to={props.q.repo && props.q.seat ? `${props.q.repo}/${props.q.seat}` : null}
          standing={props.standing}
          leave={props.leave}
          closed={props.closed ?? false}
        />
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
        <input ref={desk} required pattern="[\w.\-]+/[\w.\-]+" value={localStorage.getItem(KEY_DESK) ?? DEFAULT_DESK} />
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
  const [data, { refetch }] = createResource(src, (s) => load(s));
  // This browser's saved read of the desk (D8), shown while the first live read of a sign-in loads, never after it.
  const [cached, setCached] = createSignal<{ src: { token: string; desk: string }; loaded: Loaded } | null>(null);
  createEffect(
    on(src, (s) => {
      setCached(null);
      const snap = s === null ? null : loadSnapshot(localStorage, s.desk);
      if (s === null || snap === null) return;
      load(s, snap).then(
        (l) => {
          if (src() === s && data.loading && !data()) setCached({ src: s, loaded: l });
        },
        (e) => console.warn(`the saved read could not be shown: ${(e as Error).message}`),
      );
    }),
  );
  /** The saved read's time, local, while it is what the page shows; else null. */
  const stale = (): string | null => {
    const c = cached();
    if (!c || data.error || data() || !data.loading || c.src !== src()) return null;
    return c.loaded.at.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  };
  // data() re-throws a failed read, which would abort the update that should show the failure; data.error says it.
  const loaded = () => (data.error ? undefined : (data() ?? (stale() !== null ? cached()!.loaded : undefined)));

  const [authError, setAuthError] = createSignal<string | null>(null);
  // New and Changed since this viewer's last complete visit (§2.14), this browser's memory, per desk and login; the
  // map advances once per load, and only when the reading was whole and fresh: a saved read shown while the fresh
  // one loads (D8) never moves it.
  const visitMarks = createMemo(() => {
    const d = loaded();
    const s = src();
    if (!d || !s) return new Map<number, Mark>();
    const key = seenKey(s.desk, d.login);
    const complete = stale() === null && d.kit.unknown === null && d.kit.tz !== null && d.kit.quietUnknown === null;
    const v = visit(readSeen(localStorage.getItem(key)), d.all, complete);
    if (v.next !== null && complete) localStorage.setItem(key, JSON.stringify(v.next));
    return v.marks;
  });
  const markOf = (q: Question): Mark => visitMarks().get(q.number) ?? null;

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
  /** The questions the project and filters leave, before the tab picks its own. */
  const base = createMemo(() => {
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
  const filtered = () => route().project !== null || route().seat !== null || route().sev !== null || route().label !== null;
  /** The kit's reading usable for the question pages, or null: unknown, never read as empty. */
  const kit = () => {
    const k = loaded()?.kit;
    return k && k.unknown === null ? k : null;
  };
  /** Today and Tomorrow on the Deadlines page, as questions; null while unknown. */
  const days = createMemo(() => {
    const k = kit();
    if (!k || !k.tz || !k.today) return null;
    const views = base().flatMap((q) => {
      const v = k.views.get(q.number);
      return v ? [v] : [];
    });
    const d = deadlineDays(views, k.today, k.tz);
    const byNumber = new Map(base().map((q) => [q.number, q]));
    return {
      today: d.today.map((v) => byNumber.get(v.number)!),
      tomorrow: d.tomorrow.map((v) => byNumber.get(v.number)!),
      overdue: d.overdue,
      day: k.today,
    };
  });
  /** Needs you: Deadlines' decisions and every outstanding move, by day, the rest under Other moves; null while unknown. */
  const needs = createMemo(() => {
    const k = kit();
    if (!k || !k.tz || !k.today) return null;
    const views = base().flatMap((q) => {
      const v = k.views.get(q.number);
      return v ? [v] : [];
    });
    const n = needsYou(views, k.today, k.tz, Date.now());
    const byNumber = new Map(base().map((q) => [q.number, q]));
    const back = (list: NeedEntry<(typeof views)[number]>[]) => list.map((e) => ({ ...e, q: byNumber.get(e.q.number)! }));
    return { today: back(n.today), tomorrow: back(n.tomorrow), other: back(n.other), overdue: n.overdue, day: k.today };
  });
  /** The tab on show: the one the address names, else the home: Deadlines, or Blocking when both its days are empty. */
  const tab = (): Tab => {
    const t = route().tab;
    if (t !== null) return t;
    const d = days();
    return d && d.today.length === 0 && d.tomorrow.length === 0 ? "blocking" : "deadlines";
  };
  const onTab = (t: "blocking" | "open" | "moves" | "conflicts") => {
    const k = kit();
    if (!k) return [];
    return base().filter((q) => {
      const v = k.views.get(q.number);
      return v !== undefined && tabOf(v) === t;
    });
  };
  /** The Epics page's number field (V7) as typed, and as applied: 250 ms after the last key, or at once on submit. */
  const [epicNumText, setEpicNumText] = createSignal("");
  const [epicNumApplied, setEpicNumApplied] = createSignal("");
  let epicNumTimer: ReturnType<typeof setTimeout> | undefined;
  const typeEpicNum = (text: string, now = false) => {
    setEpicNumText(text);
    clearTimeout(epicNumTimer);
    if (now) setEpicNumApplied(text);
    else epicNumTimer = setTimeout(() => setEpicNumApplied(text), 250);
  };
  onCleanup(() => clearTimeout(epicNumTimer));
  /** The open epics on the Epics page: the kind and the project chosen, then the number field's. */
  const epicList = createMemo(() => {
    const k = kit();
    if (!k) return [];
    return epicsForNumber(epicsShown(k.epics, route().kind, route().project), epicNumber(epicNumApplied()), (n) => k.views.get(n)?.epic ?? null);
  });
  /** The epic open on the Epics page: the one the address names, else the first of the list; under a number, of the list only. */
  const epicOpen = createMemo(() => {
    const list = epicList();
    const n = route().epic;
    const named = n === null ? undefined : (list.find((e) => e.number === n) ?? (epicNumber(epicNumApplied()) === null ? kit()?.epics.find((e) => e.number === n) : undefined));
    return named ?? list[0] ?? null;
  });
  /** What the Epics page says when its list is empty (V7), by what selected nothing. */
  const epicsEmpty = () => {
    const k = kit();
    if (!k || k.epics.length === 0) return "This desk's export does not list epics.";
    if (epicNumApplied().trim() !== "") return `No epic or question matches “${epicNumApplied().trim()}” in this selection.`;
    const kind = route().kind;
    if (kind === "build") return "No open build plans filed in this selection.";
    if (kind === "interview") return "No open interviews filed in this selection.";
    return "No open epics in this selection.";
  };
  /** The open epic's open questions, as cards, in the kit's order. */
  const epicChildren = createMemo(() => {
    const e = epicOpen();
    if (!e) return [];
    const kids = new Set(e.children);
    return (loaded()?.all ?? []).filter((q) => kids.has(q.number));
  });
  // Closed questions, read from GitHub only while the Closed page is open, a page of 100 at a time.
  const [closedPages, setClosedPages] = createSignal(1);
  const [closed] = createResource(
    () => (route().view === "all" && tab() === "closed" && src() !== null ? { s: src()!, pages: closedPages() } : false),
    async ({ s, pages }) => {
      const out: Question[] = [];
      let more = true;
      for (let page = 1; page <= pages && more; page++) {
        const batch = await closedIssues(s.token, s.desk, page);
        more = batch.length === 100;
        for (const raw of batch) {
          const q = restQuestion(raw);
          if (q !== null && isClosedQuestion(q.labels)) out.push(q);
        }
      }
      return { questions: out, more, at: new Date().toISOString() };
    },
  );
  // The kit's stats (stats.py --json, ported), read only while the Stats page or Closed is open, through the load's
  // source: the issues the kit's reading already read are not read again, and a refresh's new load reads it anew.
  const [stats] = createResource(
    () => (route().view === "all" && (tab() === "stats" || tab() === "closed") ? (loaded()?.source ?? false) : false),
    async (source) => ({ ...(await buildStats(source, Date.now())), at: new Date().toISOString() }),
  );
  // Closed's chips (7.6): the close kinds and the stamped ones hidden, this browser's memory; nothing hidden at first.
  const [hidden, setHidden] = createSignal<Set<string>>(new Set(JSON.parse(localStorage.getItem(KEY_HIDDEN) ?? "[]") as string[]));
  const toggleHidden = (k: string) => {
    const next = new Set(hidden());
    if (next.has(k)) next.delete(k);
    else next.add(k);
    localStorage.setItem(KEY_HIDDEN, JSON.stringify([...next].sort()));
    setHidden(next);
  };
  /** "Clear filters" on Closed (V9): no repository, no search, no hidden kind. */
  const clearClosedFilters = () => {
    localStorage.setItem(KEY_HIDDEN, "[]");
    setHidden(new Set<string>());
    setClosedSearch("");
    if (route().project !== null) location.hash = link({ project: null });
  };
  /** Each closed question's close kind, as the kit's stats read it; null while unknown (no kind is then hidden). */
  const closeKinds = createMemo((): Map<number, string> | null => {
    const r = stats.error || stats.loading ? undefined : stats();
    if (!r || "unknown" in r.doc) return null;
    const rows = r.doc["rows"] as { number: number; state: string; close_kind: string | null }[];
    return new Map(rows.filter((x) => x.state === "closed" && x.close_kind !== null).map((x) => [x.number, x.close_kind!]));
  });
  const kindOf = (n: number) => closeKinds()?.get(n) ?? null;
  const stamped = (n: number) => loaded()?.kit.stamps.has(n) ?? false;
  /** Closed's search box (7.6): over the title and the number, kept for this page view only. */
  const [closedSearch, setClosedSearch] = createSignal("");
  /** The closed questions the project, the filters, the chips and the search leave: each holds through every page read. */
  const closedShown = createMemo(() => {
    const c = closed.error ? undefined : closed();
    if (!c) return [];
    const r = route();
    return searchLeaves(chipsLeave(c.questions, kindOf, stamped, hidden()), closedSearch()).filter(
      (q) =>
        (r.project === null || (q.repo ?? MISFILED) === r.project) &&
        (r.seat === null || q.seat === r.seat) &&
        (r.sev === null || q.severity === r.sev) &&
        (r.label === null || q.labels.includes(r.label)),
    );
  });
  /** The conflicts on their tab's left nav, and the one open: the address's, else the first (7.4). */
  const conflictList = createMemo(() => (tab() === "conflicts" ? onTab("conflicts") : []));
  const conflictOpen = createMemo(() => {
    const list = conflictList();
    const n = route().conflict;
    return (n === null ? list[0] : (list.find((q) => q.number === n) ?? list[0])) ?? null;
  });
  const shown = createMemo(() => {
    const t = tab();
    if (t === "conflicts") return [];
    if (t === "all") return base();
    if (t === "deadlines") {
      const d = days();
      return d ? [...d.today, ...d.tomorrow] : [];
    }
    if (t === "needs") {
      const n = needs();
      return n ? [...n.today, ...n.tomorrow, ...n.other].map((e) => e.q) : [];
    }
    if (t === "epics") return epicChildren();
    if (t === "closed") return closedShown();
    if (t === "stats") return [];
    return onTab(t);
  });
  /** A tab's count in the menu: Blocking's is the kit's blocking_count (each blocking epic once) unless filtered. */
  const count = (t: Tab): string => {
    if (!loaded()) return "…";
    if (t === "all") return String(base().length);
    if (t === "closed") return closed() && !closed.error ? `${closedShown().length}${closed()!.more ? "+" : ""}` : "";
    if (t === "stats" || t === "needs") return "";
    if (!kit()) return "?";
    if (t === "deadlines") {
      const d = days();
      return d ? String(d.today.length) : "?";
    }
    if (t === "epics") return String(epicsShown(kit()!.epics, null, route().project).length);
    if (t === "blocking" && !filtered()) return kit()!.blockingCount === null ? "?" : String(kit()!.blockingCount);
    return String(onTab(t).length);
  };
  const TAB_NAMES: Record<Tab, string> = {
    needs: "Needs you",
    deadlines: "Deadlines",
    blocking: "Blocking",
    open: "Open",
    moves: "Your moves",
    conflicts: "Conflicts",
    epics: "Epics",
    closed: "Closed",
    stats: "Stats",
    all: "All",
  };
  const blockingEpicsShown = () => {
    const k = kit();
    if (!k || tab() !== "blocking") return [];
    const p = route().project;
    return k.blockingEpics.filter((e) => p === null || e.repo === p);
  };
  /** The tab's A/B pair (7.2): Blocking's or Open's own category, only while no filter is on. */
  const pair = (): Trial | null => {
    const k = kit();
    const t = tab();
    if (!k || filtered() || (t !== "blocking" && t !== "open")) return null;
    return k.trials.find((p) => p.category === (t === "blocking" ? "blocking" : "free")) ?? null;
  };
  const standing = (): Standing => {
    const d = loaded();
    const owner = d?.kit.owner ?? null;
    return { owner, isOwner: d && owner ? d.login.toLowerCase() === owner.toLowerCase() : null };
  };
  /** Leaves an entry for the secretary as the signed-in person (src/lib/inbox-write.ts), then reads the desk again. */
  const leave: Leave = async (w: InboxWrite, replaces: number[] = []) => {
    const s = src();
    if (s === null) throw new Error("not signed in");
    const sent = await sendInbox(
      {
        addLabel: (n) => addLabels(s.token, s.desk, n, ["inbox:pending"]),
        removeLabel: (n) => removeLabel(s.token, s.desk, n, "inbox:pending"),
        comment: (n, body) => postComment(s.token, s.desk, n, body),
        open: (title, body, label) => createIssue(s.token, s.desk, title, body, [label]),
        close: (n, why) => closeIssue(s.token, s.desk, n, why),
      },
      w,
      replaces,
    );
    void refetch();
    return sent;
  };
  /** The person's own orders still waiting with the secretary: a new one replaces them. */
  const pendingOrders = () => {
    const d = loaded();
    if (!d) return [];
    return d.kit.pendingOrders.filter((o) => o.from !== null && o.from.toLowerCase() === d.login.toLowerCase()).map((o) => o.issue);
  };
  /** The owner-only reason for a viewer who is not the desk's owner, or null for the owner. */
  const ownerBlocked = (what: string): string | null => {
    const st = standing();
    if (st.isOwner === null) return "the desk's owner is unknown (the kit's reading failed)";
    return st.isOwner ? null : `only the desk's owner (${st.owner}) ${what}`;
  };
  /** Undo (5.5): the signed-in person's own answer, while it settles, taken back as the question now stands. */
  const undo = async (q: Question): Promise<string> => {
    const s = src();
    const d = loaded();
    if (s === null || !d || !d.kit.owner) throw new Error("Nothing was undone: the desk's owner is unknown.");
    let t;
    try {
      const [open, blueprints] = await Promise.all([fetchIssues(githubGraphQL(s.token), s.desk, "OPEN"), deskFile(s.token, s.desk, ".blueprints.toml")]);
      t = undoTarget(open.find((x) => x.number === q.number), d.login, d.kit.owner, secretaryOf(blueprints));
    } catch (e) {
      throw new Error(`Unknown whether your answer still settles (${(e as Error).message}); nothing was undone.`);
    }
    if (!t.ok) throw new Error(`Nothing was undone: ${t.why}.`);
    await deleteComment(s.token, s.desk, t.comment);
    try {
      await leave(undoNote(q.number, new Date()));
    } catch (e) {
      void refetch();
      return `Your answer is taken back (its comment deleted), but the note asking the secretary to tell the asker was not left: ${(e as Error).message}`;
    }
    return "Your answer is taken back (its comment deleted); the secretary is asked to tell the asker to stop any work begun on it.";
  };
  /** Pause (5.5): the owner's late answer holding a closed decision, then the note for the secretary. */
  const doPause = async (q: Question): Promise<string> => {
    const s = src();
    const d = loaded();
    if (s === null || !d) throw new Error("not signed in");
    const p = pause(q.number, d.login, d.kit.owner, new Date());
    await postComment(s.token, s.desk, q.number, p.answer);
    try {
      await leave(p.note);
    } catch (e) {
      return `Paused with a late answer, but the note asking the secretary to tell the asker was not left: ${(e as Error).message}`;
    }
    return "Paused: a late answer holds the decision, and the secretary is asked to tell the asker.";
  };
  /** The actions a card offers this viewer: Undo on an answer of theirs that settles; Pause and the stamp on Closed. */
  const actionsFor = (q: Question, closedCard: boolean): CardAction[] => {
    const d = loaded();
    if (!d) return [];
    const out: CardAction[] = [];
    const v = d.kit.views.get(q.number);
    const me = d.login.toLowerCase();
    const isOwner = d.kit.owner !== null && me === d.kit.owner.toLowerCase();
    if (!closedCard && v && v.moveDone === null && ((v.bucket === "settling" && isOwner) || (v.bucket === "notice" && v.notice?.by.toLowerCase() === me))) {
      out.push({ label: "Undo my answer", title: "delete your answer before it settles, and have the secretary tell the asker", run: () => undo(q), blocked: null });
    }
    // Pause holds a decision: none on a withdrawal, whose question was never decided; offered where the kind is unknown
    if (closedCard && !["moot", "withdrawn", "retracted"].includes(kindOf(q.number) ?? "")) {
      out.push({ label: "Pause", title: "a late answer holding this decision until you answer again", run: () => doPause(q), blocked: ownerBlocked("pauses a decision") });
    }
    if (closedCard) {
      if (stampOffered(kindOf(q.number), stamped(q.number))) {
        out.push({
          label: "Seen, I'm content",
          title: "your thumbs-up on the issue, which the kit reads as your stamp",
          run: async () => {
            const s = src();
            if (s === null) throw new Error("not signed in");
            await thumbsUp(s.token, s.desk, q.number);
            void refetch();
            return "Stamped: seen, and content.";
          },
          blocked: ownerBlocked("stamps a close"),
        });
      }
    }
    return out;
  };
  /** On a card of the tab's A/B pair, its star after its answer (owner only). */
  const starFor = (q: Question): { run: () => Promise<string>; blocked: string | null } | null => {
    const p = pair();
    if (!p || (p.a.number !== q.number && p.b.number !== q.number)) return null;
    return {
      blocked: ownerBlocked("records which matters more"),
      run: async () => {
        const sent = await leave(star(p.showing, q.number, new Date()));
        return `#${q.number} recorded as the more important (issue #${sent.issue}).`;
      },
    };
  };
  /** One question's card, at index I of the page's list (j/k walk it). */
  const card = (q: Question, i: number, extra: { lead?: JSX.Element; startOpen?: boolean; closed?: boolean } = {}) => (
    <Card
      q={q}
      kit={loaded()?.kit.views.get(q.number)}
      login={loaded()?.login ?? ""}
      owner={loaded()?.kit.owner ?? null}
      tz={loaded()?.kit.tz ?? null}
      showRepo={project() === null}
      mark={markOf(q)}
      staleDays={staleDays()}
      focused={focus() === i}
      link={link}
      {...extra}
      fetchComments={(issue) => {
        const s = src();
        return s === null ? Promise.resolve([]) : issueComments(s.token, s.desk, issue);
      }}
      post={(issue, body) => {
        const s = src();
        if (s === null) return Promise.reject(new Error("not signed in"));
        return postComment(s.token, s.desk, issue, body);
      }}
      doneBlocked={doneBlocked()}
      actions={actionsFor(q, extra.closed ?? false)}
      star={starFor(q)}
      standing={standing()}
      leave={leave}
      done={async (remarks) => {
        const s = src();
        const v = loaded()?.kit.views.get(q.number);
        const owner = loaded()?.kit.owner;
        if (s === null || !v?.move || !owner) throw new Error("Nothing was posted: no move stands here to mark done.");
        await markDone(s, owner, q.number, v.move, remarks);
        void refetch();
      }}
    />
  );
  /** A Deadlines row's lead: when its default takes effect, and by when to answer if that falls in the quiet hours. */
  const when = (q: Question, overdue: boolean) => {
    const k = loaded()!.kit;
    const v = k.views.get(q.number)!;
    return (
      <>
        <strong>{overdue ? "Past: " : ""}default {whenLocal(v.default_at!, k.tz!)}</strong>
        <Show when={v.quiet === true && v.answerBy}>
          <span class="quiet"> · in your quiet hours: answer by {whenLocal(v.answerBy!, k.tz!)}</span>
        </Show>
        <Show when={v.deadline}>
          <span> · deadline {v.deadline}</span>
        </Show>
      </>
    );
  };
  const doneBlocked = (): string | null => {
    const d = loaded();
    if (!d) return "the desk is not read yet";
    if (d.kit.owner === null) return "the desk's owner is unknown (the kit's reading failed), so no Done is offered";
    if (d.login.toLowerCase() !== d.kit.owner.toLowerCase()) return `only the desk's owner (${d.kit.owner}) marks a move done`;
    return null;
  };
  /** The page's sources for its foot (B7): the desk always, and what the open page read besides. */
  const sources = createMemo((): SourceEntry[] => {
    const d = loaded();
    const s = src();
    if (!d || !s) return [];
    const k = d.kit;
    const out: SourceEntry[] = [
      deskEntry({ desk: s.desk, login: d.login, at: d.at.toISOString(), unknown: k.unknown, tz: k.tz, quietUnknown: k.quietUnknown }),
    ];
    const t = route().view === "all" ? tab() : null;
    if (t === "closed") {
      const c = readEntry("Closed questions", `GitHub, ${s.desk}`, {
        loading: closed.loading,
        error: closed.error,
        at: closed.error || closed.loading ? null : (closed()?.at ?? null),
        unknown: null,
      });
      if (c) out.push(c);
    }
    if (t === "stats" || t === "closed") {
      const r = stats.error || stats.loading ? undefined : stats();
      const e = readEntry("Statistics", "the kit's stats, ported, over the desk's issues", {
        loading: stats.loading,
        error: stats.error,
        at: r?.at ?? null,
        unknown: r && "unknown" in r.doc ? String(r.doc["unknown"]) : null,
      });
      if (e) out.push(e);
    }
    return out;
  });
  /** What Ctrl-K can find: the open questions by the tab they are on, the epics, and the closed ones once read. */
  const findable = createMemo((): Found[] => {
    const d = loaded();
    if (!d) return [];
    const k = d.kit;
    const out: Found[] = [];
    for (const q of d.all) {
      const v = k.views.get(q.number);
      const t = v ? tabOf(v) : "open";
      const type = t === "moves" ? "move" : t === "conflicts" ? "conflict" : "question";
      out.push({
        type,
        number: q.number,
        title: q.title,
        text: `${q.body} ${q.tag ?? ""}`,
        repo: q.repo,
        seat: q.seat,
        labels: q.labels,
        priority: v?.priority?.p ?? null,
        href: toHash({ ...HOME, tab: t, conflict: t === "conflicts" ? q.number : null }),
        where: typeWords[type],
      });
    }
    for (const e of k.epics.filter((x) => x.state === "open"))
      out.push({
        type: "epic",
        number: e.number,
        title: e.title,
        text: `${e.body} ${e.kind}`,
        repo: e.repo,
        seat: e.seat,
        labels: [],
        priority: null,
        href: toHash({ ...HOME, tab: "epics", epic: e.number }),
        where: typeWords.epic,
      });
    const c = closed.loading || closed.error ? undefined : closed();
    for (const q of c?.questions ?? [])
      out.push({
        type: "closed",
        number: q.number,
        title: q.title,
        text: q.body,
        repo: q.repo,
        seat: q.seat,
        labels: [],
        priority: null,
        href: q.url,
        where: typeWords.closed,
      });
    return out;
  });
  const closedGap = (): string | null =>
    closed() && !closed.error ? null : "Closed questions are searched once the Closed page has read them.";
  const pageLinks = (): PageLink[] => TABS.map((t) => ({ name: TAB_NAMES[t], href: toHash({ ...HOME, tab: t }) }));
  const goTo = (href: string, number: number | null) => {
    if (!href.startsWith("#")) {
      window.open(href, "_blank", "noopener");
      return;
    }
    location.hash = href;
    if (number !== null) setTimeout(() => document.getElementById(`q-${number}`)?.scrollIntoView({ block: "center" }), 300);
  };
  // After shown on purpose: a memo runs at creation, and before shown exists it would die in the dark (it did).
  const fresh = createMemo(() => {
    const ms = shown().map(markOf);
    return { added: ms.filter((m) => m === "new").length, changed: ms.filter((m) => m === "changed").length };
  });

  return (
    <Show
      when={src() !== null}
      fallback={<SignIn onDone={signIn} error={authError() ?? undefined} />}
    >
      <div class="desk">
        <aside class="projects">
          <a class="proj" classList={{ on: route().view === "all" && route().project === null }} href={toHash({ ...route(), view: "all", project: null, seat: null })}>
            <span>All projects</span>
            <span class="count">{loaded()?.all.length ?? "…"}</span>
          </a>
          <a class="proj" classList={{ on: route().view === "seats" }} href="#/seats">
            <span>Seats</span>
          </a>
          <a class="proj" classList={{ on: route().view === "research" }} href="#/research">
            <span>Research</span>
          </a>
          <a class="proj" classList={{ on: route().view === "health" }} href="#/health">
            <span>Health</span>
          </a>
          <For each={loaded()?.projects ?? []}>
            {(p) => (
              <a
                class="proj"
                classList={{ on: route().project === p.id, empty: p.questions.length === 0 }}
                href={toHash({ ...route(), view: "all", project: p.id, seat: null })}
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
            <h1>
              {route().view === "seats" ? "Seats" : route().view === "health" ? "Health" : route().view === "research" ? "Research" : TAB_NAMES[tab()]}
              <Show when={route().view === "all" && project()}>{(p) => <span class="of"> · {p().id}</span>}</Show>
            </h1>
            <span class="keys" title="keyboard">j/k move · enter unfold · a answer · x GitHub</span>
            <span class="who">
              {src()?.desk} · as {loaded()?.login ?? "…"} ·{" "}
              <button
                class="link"
                onClick={() => {
                  void refetch();
                }}
              >
                refresh
              </button>{" "}
              ·{" "}
              <Palette records={findable()} pages={pageLinks()} closedGap={closedGap()} go={goTo} />{" "}
              ·{" "}
              <button class="link" onClick={signOut}>
                sign out
              </button>
            </span>
          </div>
          <nav class="tabs" aria-label="Questions">
            <For each={[...TABS]}>
              {(t) => (
                <a
                  classList={{
                    on: route().view === "all" && tab() === t,
                    grey: t === "deadlines" && days() !== null && days()!.today.length + days()!.tomorrow.length === 0,
                  }}
                  href={toHash({ ...route(), view: "all", tab: t })}
                >
                  {TAB_NAMES[t]} <span class="count">{count(t)}</span>
                </a>
              )}
            </For>
          </nav>
          <Show when={stale()}>
            {(at) => (
              <p class="stalebanner" role="status">
                ⚠ Shown: this browser's saved read from {at()}. Refreshing… Answers and other writes are off until the
                fresh read lands.
              </p>
            )}
          </Show>
          <fieldset class="hold" disabled={stale() !== null}>
          <Show when={route().view === "all" && loaded()}>
            {(d) => (
              <DeskInbox
                standing={standing()}
                leave={leave}
                chain={d().kit.chain}
                known={d().repoIds}
                pendingOrders={pendingOrders}
              />
            )}
          </Show>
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
                              <a class="chip seat" href={toHash({ ...HOME, tab: "all", seat: r.seat })}>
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
          <Show when={route().view === "research" && loaded() && src()}>
            <ResearchPage
              token={src()!.token}
              repos={loaded()!
                .projects.filter((p) => p.remote !== null)
                .map((p) => ({ id: p.id, remote: p.remote! }))}
            />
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
                              <a href={toHash({ ...HOME, tab: "all", project: p.id })}>{p.id}</a>
                            </td>
                            <For each={[1, 2, 3, 4] as const}>
                              {(sv) => {
                                const n = () => p.questions.filter((q) => q.severity === sv).length;
                                return (
                                  <td>
                                    <Show when={n() > 0} fallback={<span class="zero">·</span>}>
                                      <a class="cell" data-sev={sv} href={toHash({ ...HOME, tab: "all", project: p.id, sev: sv })}>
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
            <Show when={fresh().added + fresh().changed > 0}>
              {" "}
              <span class="freshnote">
                Since your last look: {fresh().added} new, {fresh().changed} changed.
              </span>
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
          <Show when={data.loading && stale() === null}>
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
          <Show when={loaded() && !kit() && tab() !== "all" && tab() !== "closed"}>
            <p class="kitunknown unknownpage">
              Unknown: this page is read from the kit's reading of the desk, which could not be made (
              {loaded()!.kit.unknown}). Nothing here is shown as empty; the <a href={link({ tab: "all" })}>All</a> page
              lists every open question.
            </p>
          </Show>
          <Show when={blockingEpicsShown().length > 0}>
            <p class="epiclabels">
              Blocking epics:{" "}
              <For each={blockingEpicsShown()}>
                {(e) => (
                  <a class="chip epic" href={toHash({ ...route(), tab: "epics", epic: e.number, kind: null })} title={e.title}>
                    {e.kind} #{e.number}: {e.title}
                  </a>
                )}
              </For>
            </p>
          </Show>
          <Show when={pair()}>
            {(p) => (
              <Pair
                trial={p()}
                title={(n) => loaded()?.all.find((q) => q.number === n)?.title ?? ""}
                standing={standing()}
                leave={leave}
              />
            )}
          </Show>
          <Show when={tab() === "epics" && kit()}>
            {(k) => (
              <div class="epics">
                <nav class="seats kinds">
                  <a classList={{ on: route().kind === null }} href={link({ kind: null, epic: null })}>
                    all kinds <span class="count">{epicsShown(k().epics, null, route().project).length}</span>
                  </a>
                  <a classList={{ on: route().kind === BUT_RETRO_DREAM }} href={link({ kind: BUT_RETRO_DREAM, epic: null })}>
                    all but retros and dreams <span class="count">{epicsShown(k().epics, BUT_RETRO_DREAM, route().project).length}</span>
                  </a>
                  <For each={epicKinds(k().epics)}>
                    {(kind) => (
                      <a classList={{ on: route().kind === kind }} href={link({ kind, epic: null })}>
                        {epicKindName(kind)} <span class="count">{epicsShown(k().epics, kind, route().project).length}</span>
                      </a>
                    )}
                  </For>
                </nav>
                <form
                  class="epicnum"
                  onSubmit={(ev) => {
                    ev.preventDefault();
                    typeEpicNum(epicNumText(), true);
                  }}
                >
                  <label>
                    Epic or question #{" "}
                    <input
                      type="search"
                      inputmode="numeric"
                      placeholder="#123"
                      value={epicNumText()}
                      onInput={(ev) => typeEpicNum(ev.currentTarget.value)}
                    />
                  </label>
                  <Show when={epicNumText() !== ""}>
                    <button type="button" onClick={() => typeEpicNum("", true)}>
                      Clear number filter
                    </button>
                  </Show>
                </form>
                <div class="epicpage">
                  <nav class="epicnav" aria-label="Open epics">
                    <For
                      each={epicList()}
                      fallback={
                        <p>
                          {epicsEmpty()}{" "}
                          <a
                            href={link({ kind: null, epic: null })}
                            onClick={() => typeEpicNum("", true)}
                          >
                            All epics
                          </a>
                        </p>
                      }
                    >
                      {(e) => (
                        <a classList={{ on: epicOpen()?.number === e.number }} href={link({ epic: e.number })} title={e.children_why || undefined}>
                          <span class="ekind">{epicKindName(e.kind)}</span> #{e.number} {e.title}
                          <span class="ecount">{epicCount(e)}</span>
                        </a>
                      )}
                    </For>
                  </nav>
                  <Show when={epicOpen()}>
                    {(e) => (
                      <article class="findings">
                        <h2>
                          {epicKindName(e().kind)} #{e().number}: {e().title}{" "}
                          <a class="gh" href={e().url} target="_blank" rel="noopener">
                            on GitHub
                          </a>
                        </h2>
                        <p class="caveat">
                          {e().repo ?? MISFILED}
                          {e().seat ? ` · ${e().seat}` : ""} · {epicCount(e())}
                          <Show when={e().state === "closed"}> · closed</Show>
                          <Show when={e().children_why}> · {e().children_why}</Show>
                        </p>
                        <div class="body md" innerHTML={renderMarkdown(e().body)} />
                      </article>
                    )}
                  </Show>
                </div>
              </div>
            )}
          </Show>
          <Show when={tab() === "conflicts" && kit()}>
            <Show when={conflictList().length > 0} fallback={<section class="cards"><p>No conflict waits on you.</p></section>}>
              <div class="epicpage">
                <nav class="epicnav" aria-label="Conflicts">
                  <For each={conflictList()}>
                    {(q) => (
                      <a classList={{ on: conflictOpen()?.number === q.number }} href={link({ conflict: q.number })}>
                        #{q.number} {q.title}
                        <span class="ecount">
                          {kit()!.views.get(q.number)?.conflict?.answers.map((a) => a.by).join(", ") || "answers unknown"}
                        </span>
                      </a>
                    )}
                  </For>
                </nav>
                <section class="cards">
                  <Show when={conflictOpen()}>{(q) => card(q(), 0, { startOpen: true })}</Show>
                </section>
              </div>
            </Show>
          </Show>
          <Show when={tab() === "stats"}>
            <Show when={stats.loading}>
              <p class="loading">Counting the desk as the kit does…</p>
            </Show>
            <Show when={stats.error}>
              <ErrorBox title="Could not count the desk" error={stats.error} />
            </Show>
            <Show when={!stats.loading && stats()}>
              {(r) => (
                <Show
                  when={!("unknown" in r().doc)}
                  fallback={<p class="kitunknown">Stats unknown: {String(r().doc["unknown"])}</p>}
                >
                  <StatsPage
                    figures={r().doc["figures"] as StatsFigures}
                    rows={r().doc["rows"] as StatsRow[]}
                  />
                </Show>
              )}
            </Show>
          </Show>
          <Show when={tab() === "closed"}>
            <p class="caveat">
              Closed questions, the most recently changed first. A late answer here changes the decision: the kit hands
              it to the asker (the owner's at once, anyone else's after the owner's objection window).
            </p>
            <label class="closedrepo">
              repository{" "}
              <select
                aria-label="Show the closed questions of one repository"
                onChange={(e) => (location.hash = link({ project: e.currentTarget.value === "" ? null : e.currentTarget.value }))}
              >
                <option value="" selected={route().project === null}>
                  All repositories
                </option>
                <For each={closedRepos((closed()?.questions ?? []).map((q) => q.repo ?? MISFILED), route().project)}>
                  {(r) => (
                    <option value={r} selected={route().project === r}>
                      {r}
                    </option>
                  )}
                </For>
              </select>
            </label>
            <label class="closedsearch">
              search{" "}
              <input
                type="search"
                placeholder="title words or #number"
                aria-label="Search the closed questions by title or number"
                value={closedSearch()}
                onInput={(e) => setClosedSearch(e.currentTarget.value)}
              />
            </label>
            <nav class="seats chips" aria-label="Hide a kind of close">
              <span>hide</span>
              <For each={[...new Set([...Object.values(CLOSE_REASONS), "other"])]}>
                {(k) => (
                  <button type="button" classList={{ on: hidden().has(k) }} aria-pressed={hidden().has(k)} onClick={() => toggleHidden(k)}>
                    {k}
                  </button>
                )}
              </For>
              <button type="button" classList={{ on: hidden().has("stamped") }} aria-pressed={hidden().has("stamped")} onClick={() => toggleHidden("stamped")}>
                stamped
              </button>
              <Show when={route().project !== null || closedSearch() !== "" || hidden().size > 0}>
                <button type="button" class="clear" onClick={clearClosedFilters}>
                  Clear filters
                </button>
              </Show>
            </nav>
            <Show when={!stats.loading && closeKinds() === null}>
              <p class="kitunknown">
                How each closed is unknown ({stats.error ? String((stats.error as Error).message ?? stats.error) : stats() && "unknown" in stats()!.doc ? String(stats()!.doc["unknown"]) : "not read"}): no kind is hidden.
              </p>
            </Show>
            <Show when={closed.loading}>
              <p class="loading">Reading the closed questions…</p>
            </Show>
            <Show when={closed.error}>
              <ErrorBox title="Could not read the closed questions" error={closed.error} />
            </Show>
          </Show>
          <Show when={tab() === "needs" && needs()}>
            {(n) => {
              const lead = (e: NeedEntry<Question>) =>
                loaded()!.kit.views.get(e.q.number)?.bucket !== "your move" ? (
                  when(e.q, n().overdue.has(e.q.number))
                ) : (
                  <strong>
                    Your move · {e.label}
                    {e.at ? ` ${whenLocal(e.at, loaded()!.kit.tz!)}` : ""}
                  </strong>
                );
              let i = 0;
              const group = (title: string, date: string | null, list: NeedEntry<Question>[]) => (
                <Show when={list.length > 0}>
                  <h2 class="day">
                    {title} <Show when={date}><span class="date">{date}</span></Show>
                  </h2>
                  <section class="cards">
                    <For each={list}>{(e) => card(e.q, i++, { lead: lead(e) })}</For>
                  </section>
                </Show>
              );
              return (
                <>
                  {group("Today", n().day, n().today)}
                  {group("Tomorrow", nextDay(n().day), n().tomorrow)}
                  {group("Other moves", null, n().other)}
                  <Show when={n().today.length + n().tomorrow.length + n().other.length === 0}>
                    <p>All caught up. No outstanding moves or deadlines today or tomorrow.</p>
                  </Show>
                </>
              );
            }}
          </Show>
          <Show
            when={tab() === "deadlines" && days()}
            fallback={
              <Show when={tab() !== "needs"}>
              <section class="cards">
                <For
                  each={shown()}
                  fallback={
                    <Show when={loaded() && (kit() || tab() === "all") && !(tab() === "closed" && closed.loading)}>
                      <Show when={tab() !== "stats" && tab() !== "conflicts" && (tab() !== "epics" || epicList().length > 0)}>
                        <p>{tab() === "epics" ? "No open question under this epic." : "Nothing here."}</p>
                      </Show>
                    </Show>
                  }
                >
                  {(q, i) => card(q, i(), { closed: tab() === "closed" })}
                </For>
                <Show when={tab() === "closed" && closed() && !closed.error && closed()!.more}>
                  <button class="secondary" disabled={closed.loading} onClick={() => setClosedPages(closedPages() + 1)}>
                    Read 100 more
                  </button>
                </Show>
              </section>
              </Show>
            }
          >
            {(d) => (
              <>
                <h2 class="day">
                  Today <span class="date">{d().day}</span>
                </h2>
                <section class="cards">
                  <For each={d().today} fallback={<p>Nothing needs you today.</p>}>
                    {(q, i) => card(q, i(), { lead: when(q, d().overdue.has(q.number)) })}
                  </For>
                </section>
                <h2 class="day">
                  Tomorrow <span class="date">{nextDay(d().day)}</span>
                </h2>
                <section class="cards">
                  <For each={d().tomorrow} fallback={<p>Nothing needs you tomorrow.</p>}>
                    {(q, i) => card(q, d().today.length + i(), { lead: when(q, false) })}
                  </For>
                </section>
              </>
            )}
          </Show>
          </Show>
          </fieldset>
          <Sources entries={sources()} />
        </main>
      </div>
    </Show>
  );
}
