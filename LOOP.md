# Loop mode (`/loop next`)

Aizu starts an unattended build with `/loop next`. Each round does the next step of the plan
(`~/.claude/plans/valiant-crafting-mccarthy.md`, see PROGRESS.md `NEXT`) to the end, then schedules the next round.
Read this file at the start of every round.

## One round

1. Read PROGRESS.md (`NOW` / `NEXT`) and the plan; pick the next step.
2. Size it against the reference (Docker WP on :8081, ours on :8084) and write the step's sub-plan into the plan
   file. **Plans are approved in loop mode**: no EnterPlanMode/ExitPlanMode, carry on.
3. Build it the usual way: ported code with `@ports` tags, dumps via `npm run upstream …`, side-by-side spec
   (≤0.5%), `tools/htmldiff.ts` / `tools/restdiff.ts` clean.
4. `npm run typecheck`, the step's spec, then the full `npx playwright test`. Don't edit `src` while tests run.
5. Update PROGRESS.md, README, docs, `tools/todo-list.txt`; `npm run todo:publish` (https://886f39xfhu.publish.my/).
6. Commit and push (green tests only), with the session's attribution lines.

## No idle time while the full suite runs

The full suite takes ~50 min. Meanwhile, start the next step:
- size it from the source files (WordPress, Divi, our port) and write its sub-plan into the plan file;
- draft its code in a separate git worktree (`git worktree add ../waupress-next`), never in the main tree: the dev
  server serves the main tree's `src` to the running tests;
- don't touch either site (no theme switches, dumps or REST writes): the suite owns them.

When the suite is green, commit and push the finished step, then bring the draft over and carry on.

## Decisions

- Low-risk choices: take the recommended option, log it in PROGRESS.md under "Decisions made in loop".
- Risky or irreversible choices: stop the loop and ask, one decision, with a recommendation.

## Never in loop mode

- Delete, remove, trash or overwrite-to-empty anything: queue it in PROGRESS.md for Aizu.
- Deploy.
- Send notifications (WhatsApp, email). The TODO page is the progress channel.
- Commit with failing tests.

## Stop the loop when

- a test still fails after ~3 real fix attempts (write what was tried in PROGRESS.md);
- something needs Aizu: a login, a QR scan, an install, a credential, a risky decision;
- the plan is finished (10i done).
