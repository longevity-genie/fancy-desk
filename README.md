# fancy-desk

A web front for a seats-kit desk ([agent-seat-blueprints](https://github.com/winternewt/agent-seat-blueprints)): every
open question of the desk, all together or per project and seat. It is a static site: your browser reads the desk
straight from GitHub's API with your own token, so the site holds no desk data and nothing passes through a server
of ours.

What it shows today: an **All** view, and a page per project (`#/p/<repo>`) with its seats as filters; each question
as a card with its severity, seat, tag, age and comments, its text one click away, its title linking to the issue.
Not yet: the kit's own priority order and answering from the page (`docs/ROADMAP.md`); until then questions are
listed by severity, then the oldest first.

## Run it locally

1. **Bun**, if you have none: `curl -fsSL https://bun.sh/install | bash` (or `pixi global install bun`).
2. **The code:**

   ```sh
   git clone https://github.com/longevity-genie/fancy-desk
   cd fancy-desk
   bun install
   bun run dev
   ```

   and open http://localhost:4321.

## Connect it to your desk

1. **Make a token** on GitHub: Settings → Developer settings → Personal access tokens → **Fine-grained tokens** →
   Generate new token:
   - **Resource owner:** the organisation (or account) that owns the desk, e.g. `longevity-genie`;
   - **Repository access:** Only select repositories → the desk repository, e.g. `desk`;
   - **Permissions:** Issues: **Read**, Contents: **Read** (Metadata: Read is added by itself).

   An organisation that requires approval for fine-grained tokens shows the token as pending until an owner
   approves it (the organisation's Settings → Personal access tokens). Already signed in with the GitHub CLI?
   `gh auth token` prints a token you can paste instead.
2. **On the page:** the desk repository as `owner/name` (e.g. `longevity-genie/desk`) and the token, then
   **Open the desk**. The token is kept in this browser's local storage and sent only to GitHub; **sign out**
   removes it.

Whoever opens the page sees only what their own token may read: the desk stays private on GitHub.

## Deploy

`bun run build` writes the static site into `dist/`; any static host serves it. `SITE_URL` and `BASE_PATH` set
where (`BASE_PATH=/fancy-desk` for a GitHub Pages project site). The build names no desk and holds no data, so
it may be public.

## Commands

| Command | What it does |
| --- | --- |
| `bun install` | install dependencies |
| `bun run dev` | dev server, http://localhost:4321 |
| `bun run build` | build the static site into `dist/` |
| `bun run preview` | serve `dist/` locally |
| `bun run check` | type-check |
| `bun test` | unit tests |

The stack is [dna-seq/mitoage](https://github.com/dna-seq/mitoage)'s: TypeScript on Bun, Astro with Solid islands.
Agents working here start from `CLAUDE.md`.
