import { createSignal, For, Show } from "solid-js";
import { hueOf } from "~/lib/views";
import { renderMarkdown } from "~/lib/markdown";

function ago(iso: string): string {
  const days = Math.floor((Date.now() - Date.parse(iso)) / 86_400_000);
  if (days < 1) return "today";
  if (days === 1) return "1 day";
  return `${days} days`;
}

/**
 * A question's "Your move" (the desk front specification, 7.5): the step the person owes outside the desk, how long it
 * has waited, and the owner's Mark as done; once a Done ended it, who did and what they said, while it settles.
 */
export function Move(props: {
  kit: {
    move: string | null;
    moveSince: string | null;
    moveDone: { by: string; text: string; at: string } | null;
  };
  done: (remarks: string) => Promise<void>;
  /** why Mark as done is not offered to this viewer (not the desk's owner), or null */
  blocked: string | null;
}) {
  const [remarks, setRemarks] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [said, setSaid] = createSignal<{ ok: boolean; text: string } | null>(null);
  const post = async () => {
    setBusy(true);
    setSaid(null);
    try {
      await props.done(remarks());
      setRemarks("");
      setSaid({ ok: true, text: "Done posted; the question settles, then the mover closes it." });
    } catch (e) {
      setSaid({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div class="move" onClick={(e) => e.stopPropagation()}>
      <Show
        when={props.kit.move !== null}
        fallback={
          <p>
            <strong>Move done</strong> by {props.kit.moveDone!.by === "person" ? "you" : "its asker"},{" "}
            {ago(props.kit.moveDone!.at)} ago
            <Show when={props.kit.moveDone!.text}>: {props.kit.moveDone!.text}</Show>. Settling, then it closes.
          </p>
        }
      >
        <p>
          <strong>Your move:</strong> {props.kit.move}
          <Show when={props.kit.moveSince}>
            {(t) => <span class="waited"> · waiting {ago(t())}</span>}
          </Show>
        </p>
        <div class="doneform">
          <input
            placeholder="remarks (optional)"
            value={remarks()}
            disabled={props.blocked !== null}
            onInput={(e) => setRemarks(e.currentTarget.value)}
          />
          <button disabled={busy() || props.blocked !== null} title={props.blocked ?? undefined} onClick={() => void post()}>
            {busy() ? "Checking…" : "Mark as done"}
          </button>
        </div>
        <Show when={props.blocked}>
          <p class="blocked">{props.blocked}</p>
        </Show>
      </Show>
      <Show when={said()}>{(s) => <p classList={{ ok: s().ok, refused: !s().ok }}>{s().text}</p>}</Show>
    </div>
  );
}

/**
 * A conflict the secretary could not reconcile (7.4): its analysis, then each person's latest answer whole, in a
 * colour that person keeps on every load. The options and the answer box follow in the card.
 */
export function Conflict(props: {
  conflict: { from: string; analysis: string; answers: { by: string; text: string; at: string }[] };
}) {
  return (
    <div class="conflict">
      <div class="analysis">
        <strong>The secretary's analysis</strong>
        <div class="body md" innerHTML={renderMarkdown(props.conflict.analysis)} />
      </div>
      <div class="voices">
        <For each={props.conflict.answers}>
          {(a) => (
            <div class="voice" style={{ "--hue": String(hueOf(a.by)) }}>
              <div class="chead">
                <strong>{a.by}</strong> · {ago(a.at)} ago
              </div>
              <div class="md" innerHTML={renderMarkdown(a.text)} />
            </div>
          )}
        </For>
      </div>
      <p class="settles">Your answer below settles it.</p>
    </div>
  );
}

/** One action a card offers (Undo, Pause, the stamp): what it posts, and why it is not offered to this viewer. */
export interface CardAction {
  label: string;
  title: string;
  /** does the work and says what it did; a refusal throws, saying why and that nothing was posted */
  run: () => Promise<string>;
  blocked: string | null;
}

/** The card's further actions, each saying what it did or why nothing was posted. */
export function Actions(props: { actions: CardAction[] }) {
  const [busy, setBusy] = createSignal(false);
  const [said, setSaid] = createSignal<{ ok: boolean; text: string } | null>(null);
  const go = async (a: CardAction) => {
    if (busy()) return;
    setBusy(true);
    setSaid(null);
    try {
      setSaid({ ok: true, text: await a.run() });
    } catch (e) {
      setSaid({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Show when={props.actions.length > 0}>
      <div class="cardactions" onClick={(e) => e.stopPropagation()}>
        <For each={props.actions}>
          {(a) => (
            <button class="secondary" disabled={busy() || a.blocked !== null} title={a.blocked ?? a.title} onClick={() => void go(a)}>
              {a.label}
            </button>
          )}
        </For>
        <For each={props.actions.filter((a) => a.blocked !== null)}>
          {(a) => (
            <p class="blocked">
              {a.label}: {a.blocked}
            </p>
          )}
        </For>
        <Show when={said()}>{(s) => <p classList={{ ok: s().ok, refused: !s().ok }}>{s().text}</p>}</Show>
      </div>
    </Show>
  );
}
