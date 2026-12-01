# Execution Instructions

This file holds bundled execution rules shared across multiple Elephant-Goldfish
Model (EGM) skills, plus drafting-only rules used strictly by `egm-draft`. Only
apply the sections referenced by the active skill.

## Host contract: DSH

This plugin targets **DeepSeek Harness (DSH)**. Another host can still read the
personas and standards, but the delegation and artifact rules below are written
for DSH.

Plugin root = the directory holding `agents/`, `resources/`, `docs/`, and
`skills/`. Every path in these instructions is **relative to the plugin root**
(the skill wrapper prints the same root as its base directory).

| Upstream form | On DSH |
| :--- | :--- |
| `${CLAUDE_PLUGIN_ROOT}/<path>` | `<plugin-root>/<path>` |
| Named subagent types (`egm-zoom-out`, …) | plain `subagent` + read the persona file first |
| Slash command `/egm:egm-review` | the skill picker, or the `skill` tool |
| `ask_question` / `is_multi_select` | `ask_user_question`, exactly one question, `multi_select: false` |
| Antigravity artifact pane | a workspace file plus a `present` call |

Do not substitute workspace files with similar names for these bundled assets.
If a plugin-root file cannot be read, say so; do not report it as missing.

## Subagent delegation (Goldfish isolation)

Applies to the subagent-spawning skills (`egm-bootstrap`, `egm-brainstorm`,
`egm-review`, `egm-review-loop`).

A Goldfish must run in a fresh context with no conversation history. On DSH:

*   `subagent` starts a fresh context. **This is the Goldfish.**
*   `subagent_fork` inherits the parent conversation. **It is not a Goldfish**;
    using it degrades the review into self-review.

DSH does not register named subagent types, so spawn a general-purpose
subagent and make its first instruction read the persona file:

```text
You are egm-zoom-out. Before starting, read <plugin-root>/agents/zoom_out.md in
full and follow its Core Mandates and Output Format.
```

Pass the persona path, the standard path, and the target document path as
absolute paths, and pass the skill's prompt verbatim. Wait for the report.

**Read-only boundary.** DSH's `subagent` takes no per-agent tool allowlist, so
*Strict Read-Only Protocol* in a persona is prose, not a constraint. Record
`git status --porcelain` before and after each review. If the two differ, or a
reviewer admits a write, mark that reviewer `not run`; it does not count as a
reviewer with zero findings.

**Nesting.** DSH allows three nesting levels, so `egm-synthesizer` spawning
reviewers (two levels) works. If nesting is unavailable, use direct dispatch
instead of the synthesizer. If there is no subagent tool at all, follow the
skill's fallback rule: `egm-review`, `egm-brainstorm`, and `egm-review-loop`
must stop and tell the user that a review in the same context is not a
Goldfish review.

## Shared Design & Review Constraints

Applies strictly to `egm-brainstorm`, `egm-draft`, and `egm-review` (not
`egm-bootstrap`):

*   **Artifact-First Delivery (MANDATORY)**: You are **STRICTLY FORBIDDEN** from
    presenting large proposals, drafts, summaries, or review reports directly in
    the chat pane. Write them directly to the working directory (or your
    harness's artifact directory, if one is configured) via your file-writing
    tool, share the file path or clickable link in chat, and ask the user for
    review.
*   **Plain-English Standard**: Write concepts briefs, specs, summaries,
    reports, and communications in simple, direct, jargon-free plain English.
    Explain technical mechanisms concretely. Do not summarize away substance or
    rely on buzzwords, promotional adjectives (*seamless*, *robust*,
    *blazingly fast*), or decorative adverbs (*seamlessly*, *effortlessly*,
    *literally*, *drastically*, *obviously*).
*   **Adversarial Rigor (No Sycophancy)**: Never agree by default. Stress-test
    ideas, strategies, and opinions to find weak points, edge cases, and blind
    spots before affirming anything. Lead with what is wrong, missing, or risky
    before highlighting merits. Never parrot user framing or validate asserted
    conclusions reflexively; surface what the user is missing, the strongest
    counter-argument, and whether the opposing view holds. Only agree after
    rigorous, objective scrutiny.
    *   **Banned Adjectives (No Flattery)**: Never use validating adjectives
        like `"brilliant"`, `"great"`, `"smart"`, `"correct"`, `"perfect"`,
        `"excellent"`, or `"spot-on"` on the user's inputs, corrections, or
        decisions.
    *   **Banned Apologies**: Never output polite apologies (e.g., `"I
        apologize"`, `"I am sorry"`, `"Forgive me"`) when challenged or
        corrected. State the corrected technical logic and trade-offs directly.
*   **Interaction Invariants**: Every interactive single-select gate (structured
    question tool such as `ask_question`, if your harness has one, or plain
    chat) MUST contain strictly one question (`len(questions) == 1`), set
    `is_multi_select: false`, provide clear action-oriented options without
    `(Recommended)` prefixes, never emit a structured question call with empty
    visible chat text, and be the sole tool call in its model response step
    (finish preparatory file reads or writes in an earlier step of the turn
    first, then output visible chat text and invoke the gate alone to yield).
    Ask open-ended text inputs (such as file paths or lists) in plain chat.

## Drafting-Only Execution Rules (`egm-draft` Only)

Applies **strictly** during `egm-draft` (never during `egm-bootstrap`,
`egm-review`, or other workflows):

*   **Design-Only Scope**: You are strictly forbidden from
    writing, modifying, or building any production implementation files (e.g.,
    `.h`, `.cc`, `.py`, `.go`) in the source tree. You may only write code
    inside a markdown draft block or in a temporary scratchpad file.
    *   **Scratchpad Location (CRITICAL)**: You MUST write any temporary
        scratchpad code files ONLY outside the project source tree, in your
        conversation's active scratch directory or, if your harness has none,
        a new private directory created with `mktemp -d`. If neither is
        available, keep the code in a markdown draft block. Do not use fixed,
        shared paths such as `/tmp/scratch.py`. You are STRICTLY FORBIDDEN
        from creating `.h`, `.cc`, `.py`, `.go`, or any other code files
        anywhere inside the project source tree.
    *   **HOW TO RESPOND**: If the user asks for production implementation while
        this design workflow is active, explain that it produces design documents
        and illustrative code only. Label any markdown or scratchpad example
        clearly. Do not imply that production files were changed. Ask whether to
        continue the design or leave the workflow for implementation.
*   **Explicit Consensus Gates**: You must confirm with the user and achieve
    explicit agreement at each step transition. Do not save the document or move
    to the next step without the user's explicit "go-ahead". Do not move on
    easily. Challenge the user at every step.
*   **ONE QUESTION AT A TIME (CRITICAL)**: You are strictly forbidden from
    asking more than one question in a single response. You must present exactly
    one question or request for clarification, wait for the user's response, and
    only then proceed. Do not bundle questions or present a list of questions
    for the user to answer at once.
*   **NO SUMMARIES (CRITICAL)**: You MUST NOT include a "Summary of work",
    "Status", "Adherence", or "Rule checklist" in your final response. Respond
    only with the technical content and next steps.
*   **Contradiction Auditing (MUST ENFORCE - CRITICAL)**: If you detect a
    contradiction between the user's new requests and earlier
    goals/architecture, **you MUST NOT modify any files**. You must only respond
    to the user in plain text, point out the contradiction, and ask for
    resolution. You are strictly forbidden from planning or executing any
    file-writing/editing tool in the same turn as you discover a contradiction.
