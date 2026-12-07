import { For, type JSX, Show } from "solid-js";
import { CLOSE_REASONS } from "~/lib/kit/stats";

/** The kit's stats document (classes/desk/stats.py --json, src/lib/kit/stats.ts), as this page reads it. */
export interface StatsFigures {
  when: string;
  tz: string;
  filed: number;
  open: number;
  closed: number;
  epics: Record<string, number>;
  split: [string, number][];
  kinds: Record<string, number>;
  stuck: [number | string, string, number][];
  moves: [number | string, string, number][];
  unordered: string;
  next: [string, string, string, string][];
  days: [string, number, number][];
  answers: number;
  relayed: number;
  hours: [string, number][];
  soon: [string, string][];
  blocking: string[];
  fatigue: [[number, number][], number, number] | null;
  within: [number, number] | null;
}
export interface StatsRow {
  number: number;
  url: string;
  title: string;
  repo: string;
  seat: string;
  state: string;
  close_reason: string | null;
  close_kind: string | null;
  close_label: string | null;
  close_line: string | null;
  closed_at: string | null;
}

const OPEN_KINDS: [string, string][] = [
  ["waiting", "waiting on you"],
  ["with its asker", "with their askers"],
  ["your move", "your move"],
  ["settling", "settling"],
  ["notice", "answered by others"],
  ["contested", "contested"],
];

/** A row of bars, each a share of the whole, with its count. */
function Bars(props: { items: { label: string; n: number; kind?: string }[] }): JSX.Element {
  const top = () => Math.max(1, ...props.items.map((i) => i.n));
  return (
    <table class="bars">
      <tbody>
        <For each={props.items}>
          {(i) => (
            <tr>
              <th scope="row">{i.label}</th>
              <td class="n">{i.n}</td>
              <td class="track">
                <span class="fill" data-kind={i.kind ?? ""} style={{ width: `${(100 * i.n) / top()}%` }} />
              </td>
            </tr>
          )}
        </For>
      </tbody>
    </table>
  );
}

/**
 * The Stats page (the desk front specification, 7.7): every close reason the kit names in its own colour, each question
 * closed as anything else with the line or label that closed it, and the kit's other figures as it computes them.
 */
export function StatsPage(props: { figures: StatsFigures; rows: StatsRow[] }): JSX.Element {
  const f = () => props.figures;
  const split = () => new Map(f().split);
  const known = () => Object.entries(CLOSE_REASONS).map(([reason, kind]) => ({ label: reason, n: split().get(reason) ?? 0, kind }));
  const others = () => props.rows.filter((r) => r.state === "closed" && r.close_kind === "other");
  const pct = (a: number, b: number) => (b ? ` (${Math.round((100 * a) / b)} %)` : "");
  return (
    <div class="stats">
      <p class="caveat">
        As the kit counts them (its stats.py), as of {f().when} ({f().tz}). Since the desk began: {f().filed} filed,{" "}
        {f().open} open, {f().closed} closed. Epics filed:{" "}
        {Object.entries(f().epics)
          .map(([k, n]) => `${k} ${n}`)
          .join(", ")}
        .
      </p>

      <section>
        <h2>How they close</h2>
        <Bars items={known()} />
        <Show when={others().length > 0}>
          <h3>Closed as anything else</h3>
          <ul class="others">
            <For each={others()}>
              {(r) => (
                <li>
                  <a href={r.url} target="_blank" rel="noopener">
                    #{r.number}
                  </a>{" "}
                  {r.title} — {r.close_reason}
                  <Show when={r.close_line ?? r.close_label}>
                    {(why) => (
                      <>
                        {" "}
                        · <code>{why()}</code>
                      </>
                    )}
                  </Show>
                </li>
              )}
            </For>
          </ul>
        </Show>
      </section>

      <section>
        <h2>Open now</h2>
        <Bars items={OPEN_KINDS.map(([k, label]) => ({ label, n: f().kinds[k] ?? 0 }))} />
        <Show when={f().stuck.length > 0}>
          <p>
            With their askers 7 days or more: {f().stuck.map(([n, who, d]) => `#${n} ${who} (${d} d)`).join(", ")}
          </p>
        </Show>
        <Show when={f().moves.length > 0}>
          <p>
            Your move, 7 days or more past its deadline: {f().moves.map(([n, who, d]) => `#${n} from ${who} (${d} d)`).join(", ")}
          </p>
        </Show>
        <p>
          This week: {f().soon.length} default{f().soon.length === 1 ? " stands" : "s stand"} within 7 days unless
          answered; {f().blocking.length} question{f().blocking.length === 1 ? " blocks" : "s block"} a seat
          {f().blocking.length ? ` (${f().blocking.join(", ")})` : ""}.
        </p>
        <Show when={f().unordered}>
          <p>Next up: not ordered, since {f().unordered}.</p>
        </Show>
        <Show when={f().next.length > 0}>
          <p>
            Next up:{" "}
            <For each={f().next}>
              {([rank, age, asker, url], i) => (
                <>
                  {i() ? " · " : ""}
                  {rank} {age} old {asker}{" "}
                  <a href={url} target="_blank" rel="noopener">
                    #{url.split("/").pop()}
                  </a>
                </>
              )}
            </For>
          </p>
        </Show>
      </section>

      <section>
        <h2>The last 7 days</h2>
        <table class="days">
          <thead>
            <tr>
              <th>day</th>
              <th>filed</th>
              <th>closed</th>
            </tr>
          </thead>
          <tbody>
            <For each={f().days}>
              {([d, n, c]) => (
                <tr>
                  <td>{d}</td>
                  <td>{n}</td>
                  <td>{c}</td>
                </tr>
              )}
            </For>
          </tbody>
        </table>
      </section>

      <section>
        <h2>Your answers by hour</h2>
        <p class="caveat">
          {f().answers}
          {f().relayed ? `; ${f().relayed} relayed from a chat by a seat, timed by the relay` : ""}.
        </p>
        <Bars items={f().hours.map(([label, n]) => ({ label, n }))} />
        <Show when={f().within}>
          {(w) => (
            <p>
              Answered within 24 h: {w()[0]} of {w()[1]} filed more than a day ago (closes on the default counted;
              withdrawn left out).
            </p>
          )}
        </Show>
        <p>
          <Show
            when={f().fatigue}
            fallback={<>Fatigue: no relayed answer marked with what it took in the last 30 days.</>}
          >
            {(fa) => (
              <Show
                when={fa()[1] > 0}
                fallback={<>Fatigue: {fa()[2]} sittings in 30 days, none with three marked answers.</>}
              >
                Fatigue, the recommendation taken by thirds of a sitting, {fa()[1]} sitting{fa()[1] === 1 ? "" : "s"} in
                30 days{fa()[2] ? ` (${fa()[2]} shorter left out)` : ""}:{" "}
                {(["first", "middle", "last"] as const)
                  .map((name, i) => `${name} ${fa()[0][i]![0]}/${fa()[0][i]![1]}${pct(fa()[0][i]![0], fa()[0][i]![1])}`)
                  .join(", ")}
                . A rise late in a sitting is fatigue, not endorsement.
              </Show>
            )}
          </Show>
        </p>
      </section>
    </div>
  );
}
