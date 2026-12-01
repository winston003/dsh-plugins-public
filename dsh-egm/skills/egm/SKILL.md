---
name: egm
description: >-
  Elephant-Goldfish Model (EGM) design review: a context-rich Elephant drafts a
  specification, zero-context read-only Goldfish review it, and the human decides
  the trade-offs. Use when writing a design document, specification or technical
  plan; reviewing an existing document (README, PR plan, design draft); checking
  whether documents have drifted from the code; or documenting an existing
  codebase. This is the entry point and dispatches to egm-brainstorm, egm-draft,
  egm-review, egm-resolve, egm-lite, egm-bootstrap and egm-drift-report.
---

# EGM entry point (Elephant–Goldfish Model)

One sentence: **put the person who writes the plan and the reviewers who judge it
into two contexts that share no memory, with one document that must stand on its
own as the only interface.** A Goldfish gets the document (plus the source the
document links to) and never the conversation. Anything the document leaves
implicit, but you assumed "obviously known", becomes a finding.

## Read first

`docs/dsh.md` under the plugin root: the host contract (subagent mapping,
read-only boundary, question gates, artifact directory). Its rules override
host-specific wording inside the stage skills.

## Loading a stage skill

The eight stage skills set `disable-model-invocation: true`, so they are absent
from the model-facing catalog and the `skill` tool reports
`not available for model invocation`. Load them either way:

- **Model side**: read `skills/<name>/SKILL.md` in full, then follow it.
- **User side**: pick it in the skill picker; user invocation is not gated.

Do not conclude from a failed `skill` call that the skill is missing.

## Dispatch

| Intent | Load |
| :--- | :--- |
| An idea that is not yet a decision | `egm-brainstorm` |
| Notes, a brief, or a settled direction to turn into a spec | `egm-draft` |
| A written document to review | `egm-review` |
| Findings to adjudicate and apply | `egm-resolve` |
| A small change, a bug fix, one spec section | `egm-lite` |
| An existing codebase with no documentation | `egm-bootstrap` |
| Suspect the documents drifted from the code | `egm-drift-report` |
| A custom reviewer group and standards | `egm-review-loop` |

The sequence is not mandatory. Use whichever skill clears the current bottleneck.

## Four invariants

1. **Goldfish means a fresh context.** Spawn with a fresh-context subagent;
   never with a fork that inherits the conversation, which turns the review into
   self-review. Pass three absolute paths: persona, standard, target document.
2. **A reviewer that failed is `not run`.** Never count it as a reviewer with
   zero findings. Every report carries a `Reviewer Status` table.
3. **Artifacts go to files.** Drafts and reports are written to the workspace;
   chat carries the path, and `present` registers the deliverable. Never dump a
   multi-page plan into the conversation.
4. **The human decides.** For an architectural choice, ask one question, single
   select, no recommended option. Do not choose on the author's behalf.

## Three criteria

- **Alternatives Rule**: one proposed path is not a specification. List the
  rejected options and the concrete technical reason for each rejection.
- **Zero-Decision Rule**: if the implementer still has to make a design choice,
  the plan fails. Name the file paths.
- **Paraphrase Rule**: a reviewer first restates "what this proposes" and "how
  the existing system works". If it cannot, that is a Blocker; a wrong
  paraphrase is itself a finding.

## Boundaries

EGM does not replace tests or human judgment. A full review spawns several
fresh-context reviewers and is not cheap; small changes belong in `egm-lite`.
Judge it by total time, useful findings and rework, never by "the process ran".
