/**
 * Ctrl-K (or ⌘K, or the header's "Search" button): one box that searches the desk with typed filters (src/lib/search.ts)
 * and lists the pages. Enter opens the first result; ↓ and ↑ move; Escape closes. It never posts anything.
 */

import { createMemo, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { type Findable, matches, parseSearch, TYPES } from "~/lib/search";

export interface Found extends Findable {
  /** where choosing it goes: a hash on this page, or a full URL (opened in a new tab) */
  href: string;
  /** the page it is on, in words */
  where: string;
}

export interface PageLink {
  name: string;
  href: string;
}

const TYPE_WORDS: Record<Found["type"], string> = {
  question: "Questions",
  move: "Your moves",
  conflict: "Conflicts",
  epic: "Epics",
  closed: "Closed",
};

/** Whether a key event happened inside something the person types into, where Ctrl-K is theirs. */
function inField(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null;
  if (!t) return false;
  return t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName) || t.closest("dialog") !== null;
}

export function Palette(props: {
  records: Found[];
  pages: PageLink[];
  /** why closed questions cannot be searched now, or null when they can */
  closedGap: string | null;
  go: (href: string, number: number | null) => void;
}) {
  let dialog!: HTMLDialogElement;
  let input!: HTMLInputElement;
  const [term, setTerm] = createSignal("");
  const [sel, setSel] = createSignal(0);

  const open = () => {
    setTerm("");
    setSel(0);
    dialog.showModal();
    input.focus();
  };
  onMount(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "k" || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.isComposing) return;
      if (inField(e)) return;
      e.preventDefault();
      open();
    };
    document.addEventListener("keydown", onKey);
    onCleanup(() => document.removeEventListener("keydown", onKey));
  });

  const parsed = createMemo(() => parseSearch(term()));
  const results = createMemo((): { found: Found[]; pages: PageLink[]; error: string | null } => {
    const p = parsed();
    const words = term().trim().toLowerCase();
    const pages = props.pages.filter((pg) => words === "" || words.split(/\s+/).every((w) => pg.name.toLowerCase().includes(w)));
    if ("error" in p) return { found: [], pages: [], error: p.error };
    if (term().trim() === "") return { found: [], pages, error: null };
    const found = props.records.filter((r) => matches(p, r)).slice(0, 50);
    return { found, pages: p.words.length > 0 || p.number !== null ? pages.slice(0, 5) : [], error: null };
  });
  const flat = createMemo(() => [
    ...results().found.map((r) => ({ href: r.href, number: r.number as number | null })),
    ...results().pages.map((p) => ({ href: p.href, number: null })),
  ]);
  const choose = (i: number) => {
    const c = flat()[i];
    if (!c) return;
    dialog.close();
    props.go(c.href, c.number);
  };

  return (
    <>
      <button class="link palette-open" type="button" onClick={open} title="Search the desk (Ctrl-K)">
        search
      </button>
      <dialog ref={dialog} class="palette" onClick={(e) => e.target === dialog && dialog.close()}>
        <input
          ref={input}
          type="search"
          placeholder="Search, or filter: type: repo: seat: label: priority:"
          aria-label="Search the desk"
          maxLength={200}
          value={term()}
          onInput={(e) => {
            setTerm(e.currentTarget.value);
            setSel(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setSel(Math.min(sel() + 1, flat().length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setSel(Math.max(sel() - 1, 0));
            } else if (e.key === "Enter") {
              e.preventDefault();
              choose(sel());
            }
          }}
        />
        <Show when={results().error}>{(m) => <p class="palette-error">{m()}</p>}</Show>
        <Show when={results().found.length > 0}>
          <p class="palette-head">Found · {results().found.length}</p>
          <For each={results().found}>
            {(r, i) => (
              <button type="button" class="palette-row" classList={{ sel: sel() === i() }} onClick={() => choose(i())}>
                <span>
                  #{r.number} {r.title}
                </span>
                <span class="palette-where">{r.where}</span>
              </button>
            )}
          </For>
        </Show>
        <Show when={results().pages.length > 0}>
          <p class="palette-head">Pages</p>
          <For each={results().pages}>
            {(pg, i) => (
              <button
                type="button"
                class="palette-row"
                classList={{ sel: sel() === results().found.length + i() }}
                onClick={() => choose(results().found.length + i())}
              >
                <span>{pg.name}</span>
                <span class="palette-where">page</span>
              </button>
            )}
          </For>
        </Show>
        <Show when={term().trim() !== "" && !results().error && results().found.length === 0}>
          <p>No matches for “{term().trim()}”.</p>
        </Show>
        <Show when={props.closedGap}>{(g) => <p class="palette-gap">{g()}</p>}</Show>
        <details class="palette-help">
          <summary>Filters and keys</summary>
          <p>
            <code>type:</code> {TYPES.join(", ")} · <code>repo:</code> · <code>seat:</code> · <code>label:</code> ·{" "}
            <code>priority:P1</code>…<code>P5</code> · a number alone, or <code>#n</code>, finds that number · double quotes group
            words. Enter opens the first; ↑ ↓ move; Escape closes.
          </p>
        </details>
      </dialog>
    </>
  );
}

export const typeWords = TYPE_WORDS;
