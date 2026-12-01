# EGM on DeepSeek Harness

This plugin targets **DSH**. The upstream prompts are kept as they are; only the
host contract is replaced. Every `egm-*` skill reads this file first, and the
four rules here override host-specific wording inside those skills.

Plugin root = the directory that ships `agents/`, `resources/`, `docs/` and
`skills/`. Every path below is relative to it; the skill wrapper prints the same
root as its base directory.

## 1. Subagent mapping (does the review still count as a Goldfish review?)

| Upstream | Here |
| :--- | :--- |
| `invoke_subagent` / `Agent` / `spawn_agent` | `subagent` |
| Named subagent type `egm-zoom-out` | none; spawn a general subagent and make it read the persona first |
| Nested synthesizer | works; DSH allows three nesting levels, synthesizer → reviewers is two |

- A fresh-context spawn is the Goldfish.
- A fork that inherits this conversation is **not** a Goldfish. Using one turns
  the review into self-review, and its findings carry no information about the
  document.
- Pass three absolute paths in the spawn prompt: persona, standard, document.
- A reviewer that returns nothing, times out or errors is `not run`. It is never
  a reviewer with zero findings.
- Without a fresh-context spawn tool, `egm-review`, `egm-brainstorm` and
  `egm-review-loop` stop and say that a review in the same context is not a
  Goldfish review. Do not degrade silently.

## 2. Read-only boundary

DSH's subagent tool takes no per-agent tool allowlist, so *Strict Read-Only
Protocol* in a persona is prose, not a constraint. Record before and after every
review:

```bash
git -C <repo> status --porcelain
```

If the two differ, or a reviewer admits a write, mark that reviewer `not run`.
A reviewer that edited the document has no standing to judge it.

## 3. Question gates

Upstream `ask_question` maps to `ask_user_question`, and every upstream
interaction invariant still holds:

- exactly one entry in `questions`;
- `multi_select: false`;
- no `(Recommended)` prefix on any option;
- visible chat text first, and the gate is the only tool call in that step;
- open-ended input (paths, lists) is asked in plain chat, not forced into options.

## 4. Artifacts

Drafts, reports and briefs are workspace files. Chat carries the path, and
`present` registers the deliverable. Never dump a draft or a report into chat.

Default locations: `concepts_brief.md`, `design_draft.md`, `*_report.md` in the
working directory; approved designs in `docs/designs/<feature>.md`.

## 5. A known upstream defect that this host shares

Upstream documents that some hosts leak instruction files into subagents
(Codex #237; Antigravity leaks `AGENTS.md` / `GEMINI.md`). DSH leaks them too,
and it has been observed here: a reviewer quoted the workspace convention and
decided on its own not to follow it.

So: write the assumptions you want challenged as explicit review criteria.
Workspace conventions may stay in `AGENTS.md`, but assume they reach reviewers.

## 6. Two path traps

- The base directory reported to a skill can be a symlink path, not the real
  directory. Do not climb out of it with `../..`; resolve against the plugin
  root that this plugin registers as the resource base.
- The eight stage skills keep `disable-model-invocation: true`, so they are not
  in the model-facing catalog and the `skill` tool refuses them. Read
  `skills/<name>/SKILL.md` instead, or pick them in the skill picker.
