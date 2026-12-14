/**
 * The Research page (`#/research`): each registered repository's `docs/RESEARCH.md` (docs/RESEARCH_FORMAT.md), read
 * from GitHub with the viewer's token. While the format is a draft, a repository with none on its default branch is
 * read from its `trial/research-format` branch, and the page says so. One row per question: its state, its answer or
 * next step, what it needs from the owner, a dot per arm coloured by its verdict; opening a row shows its
 * observations, explanations, baselines and arms, each by its sentence, never by an id.
 */

import { createResource, For, Show } from "solid-js";
import { repoFile } from "~/lib/github";
import { needsOwner, NODE_KINDS, parseResearch, type Research, type ResearchNode, stateOf, verdictOf } from "~/lib/research";

export interface ResearchRepo {
  id: string;
  remote: string;
}

interface Read {
  repo: ResearchRepo;
  /** where the file was found: the default branch, the trial branch, or nowhere readable */
  from: "main" | "trial" | null;
  research: Research | null;
  error: string | null;
}

const TRIAL = "trial/research-format";
const PATH = "docs/RESEARCH.md";

async function readOne(token: string, repo: ResearchRepo): Promise<Read> {
  try {
    const main = await repoFile(token, repo.remote, PATH);
    if (main !== null) return { repo, from: "main", research: parseResearch(main), error: null };
    const trial = await repoFile(token, repo.remote, PATH, TRIAL);
    if (trial !== null) return { repo, from: "trial", research: parseResearch(trial), error: null };
    return { repo, from: null, research: null, error: null };
  } catch (e) {
    return { repo, from: null, research: null, error: (e as Error).message };
  }
}

const VERDICT_CLASS: Record<string, string> = {
  supports: "v-supports",
  contradicts: "v-contradicts",
  "real but under the bar": "v-under",
  "no effect": "v-none",
  inconclusive: "v-inconclusive",
};

const KIND_WORDS: Record<string, string> = {
  Observation: "Observations",
  Explanation: "Explanations",
  Baseline: "Baselines",
  Arm: "Arms",
};

function line(n: ResearchNode): string | null {
  if (n.kind === "Arm") return n.fields["Change"] ?? null;
  if (n.kind === "Explanation") return n.fields["Predicts"] ? `Predicts: ${n.fields["Predicts"]}` : null;
  return n.fields["Seen in"] ?? null;
}

function outcome(n: ResearchNode): string | null {
  const verdict = n.fields["Verdict"] ?? Object.entries(n.fields).find(([k]) => k.startsWith("Verdict ("))?.[1];
  return verdict ?? n.fields["Status"] ?? n.fields["State"] ?? null;
}

export function ResearchPage(props: { token: string; repos: ResearchRepo[] }) {
  const [reads] = createResource(
    () => ({ token: props.token, repos: props.repos }),
    ({ token, repos }) => Promise.all(repos.map((r) => readOne(token, r))),
  );
  const found = () => (reads() ?? []).filter((r) => r.research !== null);
  const failed = () => (reads() ?? []).filter((r) => r.error !== null);
  const none = () => (reads() ?? []).filter((r) => r.research === null && r.error === null);

  return (
    <section class="research">
      <p class="note">
        Each repository's <code>{PATH}</code>, in the <a href="https://github.com/longevity-genie/fancy-desk/blob/main/docs/RESEARCH_FORMAT.md">research format</a>.
        Dots: <span class="dot v-supports" /> supports · <span class="dot v-under" /> real but under the bar ·{" "}
        <span class="dot v-contradicts" /> contradicts · <span class="dot v-none" /> no effect ·{" "}
        <span class="dot v-inconclusive" /> inconclusive · <span class="dot" /> not scored yet.
      </p>
      <Show when={reads.loading}>
        <p class="loading">Reading each repository's research file…</p>
      </Show>
      <For each={found()}>
        {(r) => (
          <div class="research-repo">
            <h2>
              {r.repo.id}{" "}
              <Show when={r.from === "trial"}>
                <span class="chip">trial branch</span>
              </Show>{" "}
              <a class="muted" href={`https://github.com/${r.repo.remote}/blob/${r.from === "trial" ? TRIAL : "HEAD"}/${PATH}`}>
                the file
              </a>
            </h2>
            <Show when={r.research!.glossary}>{(g) => <p class="muted">Terms: {g()}</p>}</Show>
            <Show when={r.research!.problems.length > 0}>
              <p class="kitunknown">
                {r.research!.problems.length} line(s) of the file do not read: {r.research!.problems.slice(0, 3).join("; ")}
              </p>
            </Show>
            <For each={r.research!.questions}>
              {(q) => {
                const st = stateOf(q);
                const arms = q.nodes.filter((n) => n.kind === "Arm");
                const need = needsOwner(q);
                return (
                  <details class="research-q">
                    <summary>
                      <span class={`st st-${st.word}`}>{st.word}</span> <b>{q.title}</b>
                      <Show when={st.why}>
                        <div class="sub">Waiting on: {st.why}</div>
                      </Show>
                      <div class="sub">
                        {q.fields["Answer"] ? `Answer: ${q.fields["Answer"]}` : q.fields["Next"] ? `Next: ${q.fields["Next"]}` : "No next step written."}
                      </div>
                      <Show when={need}>
                        <div class="needs">Needs you: {need}</div>
                      </Show>
                      <div class="arms">
                        <For each={arms}>
                          {(a) => {
                            const v = verdictOf(a);
                            return <span class={`dot ${v ? VERDICT_CLASS[v] : ""}`} title={`${a.title}: ${outcome(a) ?? "not scored yet"}`} />;
                          }}
                        </For>{" "}
                        <span class="muted">
                          {arms.length} arm{arms.length === 1 ? "" : "s"}
                        </span>
                      </div>
                    </summary>
                    <For each={NODE_KINDS.filter((k) => q.nodes.some((n) => n.kind === k))}>
                      {(k) => (
                        <>
                          <h3>{KIND_WORDS[k]}</h3>
                          <For each={q.nodes.filter((n) => n.kind === k)}>
                            {(n) => {
                              const v = n.kind === "Arm" ? verdictOf(n) : null;
                              return (
                                <div class="research-node" title={n.id}>
                                  <b>{n.title}</b>
                                  <Show when={line(n)}>{(l) => <div class="sub">{l()}</div>}</Show>
                                  <Show when={outcome(n)}>
                                    {(o) => <div class={`outcome ${v ? VERDICT_CLASS[v] : ""}`}>{o()}</div>}
                                  </Show>
                                </div>
                              );
                            }}
                          </For>
                        </>
                      )}
                    </For>
                  </details>
                );
              }}
            </For>
          </div>
        )}
      </For>
      <Show when={!reads.loading && found().length === 0}>
        <p>No registered repository has a research file this sign-in can read.</p>
      </Show>
      <Show when={failed().length > 0}>
        <p class="kitunknown">Could not read: {failed().map((r) => `${r.repo.id} (${r.error})`).join("; ")}</p>
      </Show>
      <Show when={!reads.loading && none().length > 0}>
        <p class="muted">
          No research file, or not readable with this sign-in (GitHub does not say which): {none().map((r) => r.repo.id).join(", ")}.
        </p>
      </Show>
    </section>
  );
}
