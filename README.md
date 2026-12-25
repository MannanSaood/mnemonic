# Mnemonic

Free, interactive guides to software design and systems topics. Each lesson starts with working
code, sends it a realistic change request, shows what the change costs, then morphs the design and
walks one call through it. Code is shown in Go, Python, TypeScript and Rust, at three depths.

No accounts, no tracking. Progress and settings stay in the reader's browser (localStorage).

Live at https://mannansaood.github.io/mnemonic/

## What is in it

759 lessons across 31 complete tracks, each with its own hands-on playground:

| Track | Lessons |
|---|---|
| Software design and design patterns | 34 |
| Go internals | 28 |
| Linux | 28 |
| Networking | 32 |
| Distributed systems | 28 |
| Concurrency | 30 |
| Operating systems | 27 |
| Databases | 26 |
| System design | 21 |
| Software architecture | 14 |
| Kubernetes and cloud | 24 |
| Performance and observability | 31 |
| Reliability and SRE | 25 |
| Testing | 17 |
| Code craft | 20 |
| Security | 24 |
| Algorithms and data structures | 33 |
| Math for computer science | 28 |
| Computer architecture | 25 |
| Compilers | 26 |
| Python in depth | 24 |
| TypeScript in depth | 25 |
| Rust in depth | 27 |
| AI engineering | 22 |
| Web platform and accessibility | 22 |
| API design | 20 |
| Continuous delivery and cloud | 21 |
| Data engineering | 22 |
| Git and working together | 17 |
| React and interface state | 18 |
| Machine learning foundations | 20 |

On the home page every dot is one lesson, and each dot flies to the topic it belongs to.

`/roadmaps` has eleven paths for a role (for example "Go backend engineer"). Each is a clickable map:
stages with something to build, and for every lesson why it is there, what to learn first and what
it opens.

## Run it

```bash
npm install
npm run dev          # http://localhost:3000, live reload (search is off in dev)
npm run build        # static site in out/, plus the Pagefind search index
npm start            # serve out/ to try the built site, including search
```

For a GitHub Pages project site, build with `BASE_PATH=/<repo-name> npm run build`.

## Add a topic

A topic is one file: `content/<track>/<topic>.mdx`. No code changes are needed.

- **Frontmatter (YAML)** holds the structure: the diagram (boxes for the before and after
  designs, and the edges), the code for each language (before, the change request as added or
  replaced lines, after, and the "same request again" addition), line ranges for each role,
  the cost meter, the language-lens notes, the walk-through steps, the check question and the
  Reference page data.
- **Roadmap metadata** in the frontmatter: `prerequisites` (lesson ids), `skills` (from
  `content/skills.yaml`), `depths` (overview, engineer, deep) and `checks`, one question per
  depth.
- **A playground** (`playground.model` plus 2-4 `scenarios`): every lesson has one. Models live
  in `src/playgrounds/<name>/` (a pure `model.ts` and a `View.tsx` built from
  `src/playgrounds/kit.tsx`) and are registered in `names.ts` and `Playground.tsx`.
  `<Playground model="..." />` also works anywhere in the prose.
- **Body (MDX)** holds the prose for the nine steps, each under a heading
  `## [key] Title`, in this order: `concept`, `problem`, `pain`, `morph`, `walk`, `again`,
  `play`, `lens`, `check`. An optional `## [reference]` section adds prose to the Reference page.
- Inside the prose: `<Depth level={2}>` (Engineer) and `<Depth level={3}>` (Deep) for
  optional depth, `<Lang only="go">` for language-specific text, and
  `<Term id="interface">` for glossary hover definitions (`content/glossary.yaml`).

`content/design-patterns/strategy.mdx` is the reference example. The build checks every
topic and stops with a clear message if a step, role or line range is missing or wrong.

Tracks are listed in `content/tracks.yaml`; a track goes live when it has a topic.
Roadmap goal profiles are in `content/roadmaps/`; `src/lib/roadmap.ts` turns a profile into an
ordered path (the roadmap pages come later).

`npm test` runs the playground model and roadmap tests (no browser needed). `npm run check`
validates every lesson without a full build.

The full authoring guide, including the playground standard every lesson must meet, is in
[docs/AUTHORING.md](docs/AUTHORING.md).

## Layout

```
content/              topics, tracks, glossary
src/app/              pages: home, track, Learn, Reference, glossary
src/components/       Lesson (the 8-step workflow), Diagram (morph), CodePanel, LensBar, ...
src/lib/              content loading and validation, Shiki highlighting, MDX
design/               the visual-direction comparison and research notes
reference/            source material; reference/books/ and all PDFs are git-ignored
```

## Design

Look: "Schematic" with IBM Plex Serif for reading text, and Graphite for dark mode. Fonts are
Bricolage Grotesque, IBM Plex Serif and Martian Mono (SIL Open Font License), self-hosted by
`next/font`. See `design/research.md`.
