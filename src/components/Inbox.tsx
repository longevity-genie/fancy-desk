/**
 * What the page leaves for the desk's secretary (the kit's desk protocol, "The desk's inbox"; the desk front
 * specification, 5.2): on a card, a context request, a note and a message to the asking seat; on the bar, a note on
 * the desk and the project order; above a tab's cards, the star of its A/B pair. The owner's own instruments
 * (context, order, star) are shown to anyone else disabled, with why. The texts are src/lib/inbox-write.ts's.
 */

import { createSignal, For, type JSX, Show } from "solid-js";
import {
  contextRequest,
  deskNote,
  dmToAsker,
  type InboxWrite,
  projectOrder,
  questionNote,
  type Sent,
  star,
} from "~/lib/inbox-write";
import { parseChain } from "~/lib/kit/deskfile";

export type Leave = (w: InboxWrite, replaces?: number[]) => Promise<Sent>;

/** Who is signed in, as these forms need it: the owner's instruments are theirs alone; null while the owner is unknown. */
export interface Standing {
  isOwner: boolean | null;
  owner: string | null;
}

function ownerOnly(s: Standing): string | null {
  if (s.isOwner === true) return null;
  if (s.isOwner === null) return "the desk's owner is unknown (the kit's reading failed), so the owner's own requests are not offered";
  return `the desk's owner's own (${s.owner}); the kit never takes it from anyone else`;
}

/** What a sent entry did, said once under the form. */
function said(sent: Sent): string {
  const parts = [`Left for the secretary (#${sent.issue}); the card says "with the secretary" once the desk is read again.`];
  if (sent.labelFailed.length) {
    parts.push(
      `The label inbox:pending could not be put on ${sent.labelFailed.map((n) => `#${n}`).join(", ")} (the desk may lack the label, or this sign-in may not add it); the entry went anyway.`,
    );
  }
  if (sent.replaced.length) parts.push(`It replaces your earlier ${sent.replaced.map((n) => `#${n}`).join(", ")}, now closed.`);
  return parts.join(" ");
}

/** One form: a text box, a send button, and what happened. BUILD makes the entry from the words, or throws why not. */
function Form(props: {
  label: string;
  placeholder: string;
  initial?: string;
  blocked: string | null;
  build: (words: string) => InboxWrite;
  leave: Leave;
  replaces?: () => number[];
  rows?: number;
}) {
  const [text, setText] = createSignal(props.initial ?? "");
  const [busy, setBusy] = createSignal(false);
  const [result, setResult] = createSignal<{ ok: boolean; text: string } | null>(null);
  const go = async () => {
    if (busy()) return;
    setBusy(true);
    setResult(null);
    try {
      const sent = await props.leave(props.build(text()), props.replaces?.() ?? []);
      setResult({ ok: true, text: said(sent) });
      setText(props.initial ?? "");
    } catch (e) {
      setResult({ ok: false, text: `Nothing was left: ${(e as Error).message}` });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div class="inboxform">
      <Show when={props.blocked === null} fallback={<p class="blocked">{props.label}: {props.blocked}.</p>}>
        <textarea
          rows={props.rows ?? 2}
          placeholder={props.placeholder}
          value={text()}
          onInput={(e) => setText(e.currentTarget.value)}
        />
        <button class="secondary" disabled={busy()} onClick={() => void go()}>
          {busy() ? "Sending…" : props.label}
        </button>
      </Show>
      <Show when={result()}>{(r) => <p classList={{ sent: r().ok, refused: !r().ok }}>{r().text}</p>}</Show>
    </div>
  );
}

/** On an unfolded card: the requests about this question that go through the secretary. */
export function CardInbox(props: { issue: number; to: string | null; standing: Standing; leave: Leave; closed?: boolean }) {
  const [which, setWhich] = createSignal<"context" | "note" | "dm" | null>(null);
  const pick = (k: "context" | "note" | "dm") => setWhich(which() === k ? null : k);
  const now = () => new Date();
  return (
    <div class="cardinbox">
      <span>Through the secretary:</span>
      <Show when={!props.closed}>
        <button class="link" onClick={() => pick("context")}>
          ask for context
        </button>
      </Show>
      <button class="link" onClick={() => pick("note")}>
        a note
      </button>
      <button class="link" onClick={() => pick("dm")}>
        message the asker
      </button>
      <Show when={which() === "context"}>
        <Form
          label="Ask for context"
          placeholder="What you need to know before you answer"
          blocked={ownerOnly(props.standing)}
          build={(w) => contextRequest(props.issue, w, now())}
          leave={props.leave}
        />
      </Show>
      <Show when={which() === "note"}>
        <Form
          label="Leave the note"
          placeholder="Your words for the secretary about this question"
          blocked={null}
          build={(w) => questionNote(props.issue, w, now())}
          leave={props.leave}
        />
      </Show>
      <Show when={which() === "dm"}>
        <Form
          label="Send to the asker"
          placeholder="Your words, sent on verbatim to the seat that asked"
          blocked={props.to === null ? "the question names no asking seat (its repo: and seat: labels), so no message can reach it" : null}
          build={(w) => dmToAsker(props.issue, props.to!, w, now())}
          leave={props.leave}
        />
      </Show>
    </div>
  );
}

/**
 * On the bar: a note on the desk as a whole, and the project order (the owner's). The order is checked against the
 * desk's repositories by the kit's own reading of a chain before it is sent; an earlier order of the person's still
 * waiting is closed once this one is open.
 */
export function DeskInbox(props: {
  standing: Standing;
  leave: Leave;
  chain: string;
  known: Set<string> | null;
  pendingOrders: () => number[];
}) {
  const [which, setWhich] = createSignal<"note" | "order" | null>(null);
  const pick = (k: "note" | "order") => setWhich(which() === k ? null : k);
  const now = () => new Date();
  const orderBlocked = (): string | null => {
    const o = ownerOnly(props.standing);
    if (o !== null) return o;
    if (props.known === null) return "the desk's repos.toml cannot be read, so no order can be checked";
    return null;
  };
  return (
    <div class="deskinbox">
      <button class="link" onClick={() => pick("note")}>
        note to the secretary
      </button>{" "}
      ·{" "}
      <button class="link" onClick={() => pick("order")}>
        project order
      </button>
      <Show when={which() === "note"}>
        <Form label="Leave the note" placeholder="Your words for the secretary about the desk" blocked={null} build={(w) => deskNote(w, now())} leave={props.leave} />
      </Show>
      <Show when={which() === "order"}>
        <p class="caveat">
          The chain of projects, least important on the left: <code>a &lt; b = c &lt; d</code>. Known:{" "}
          {[...(props.known ?? [])].sort().join(", ")}.
        </p>
        <Form
          label="Send the order"
          placeholder="alpha < beta"
          initial={props.chain}
          blocked={orderBlocked()}
          build={(w) => {
            parseChain(w, props.known!);
            return projectOrder(w, now());
          }}
          leave={props.leave}
          replaces={props.pendingOrders}
          rows={1}
        />
      </Show>
    </div>
  );
}

/** A trial pair as the kit's reading gives it (`trials[]`). */
export interface Trial {
  id: string;
  category: string;
  showing: string;
  a: { formula: string; number: number };
  b: { formula: string; number: number };
  first: string;
}

/** The tab's A/B pair (7.2): which of two questions matters more; the star goes to the secretary, never to trial.tsv. */
export function Pair(props: { trial: Trial; title: (n: number) => JSX.Element; standing: Standing; leave: Leave }) {
  const [result, setResult] = createSignal<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = createSignal(false);
  // shown in the order the kit drew (`first`), never always A first
  const order = () => (props.trial.first === props.trial.b.formula ? [props.trial.b, props.trial.a] : [props.trial.a, props.trial.b]);
  const go = async (choice: number | "tie") => {
    if (busy()) return;
    setBusy(true);
    setResult(null);
    try {
      setResult({ ok: true, text: said(await props.leave(star(props.trial.showing, choice, new Date()))) });
    } catch (e) {
      setResult({ ok: false, text: `Nothing was left: ${(e as Error).message}` });
    } finally {
      setBusy(false);
    }
  };
  const blocked = () => ownerOnly(props.standing);
  return (
    <section class="pair">
      <strong>Which matters more?</strong> <span class="caveat">(the kit compares its priority formulas on your choice)</span>
      <div class="pairrow">
        <For each={order()}>
          {(side) => (
            <button class="secondary" disabled={busy() || blocked() !== null} onClick={() => void go(side.number)} title={blocked() ?? undefined}>
              #{side.number} {props.title(side.number)}
            </button>
          )}
        </For>
        <button class="link" disabled={busy() || blocked() !== null} onClick={() => void go("tie")}>
          a tie
        </button>
      </div>
      <Show when={blocked()}>{(b) => <p class="blocked">{b()}.</p>}</Show>
      <Show when={result()}>{(r) => <p classList={{ sent: r().ok, refused: !r().ok }}>{r().text}</p>}</Show>
    </section>
  );
}
