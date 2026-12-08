# Date-Room frontend

## Typechecking

Use `npm run typecheck` (`tsc -b --noEmit`).

Do NOT run bare `npx tsc --noEmit`: the root `tsconfig.json` is a solution
file (`"files": []` + project references), so it typechecks nothing and
always passes. That blind spot let a missing-import crash reach production
(fixed in PR #75).

## Commands

- `npm run dev` — Vite dev server
- `npm run typecheck` — the real typecheck (see above)
- `npm test` — vitest, single run
- `npm run build` — production build
- `npm run lint` — eslint

## Git workflow — follow CONTRIBUTING.md

Every change follows [CONTRIBUTING.md](CONTRIBUTING.md). For agents, in short:

- Never commit, push or merge to `main` or `develop`. Work on a branch named `<type>/<what-it-does>` (§2), cut from `develop` — or `hotfix/…` from `main` when production is broken.
- Open a PR with a Conventional Commits title (§3) and fill in the template. Never merge a PR yourself; a person reviews and merges it.
- Run this repo's checks (§8) before pushing. CI must be green; never leave a test red.
- Never deploy by hand (`railway up`, `vercel --prod`).
- In a fresh clone, run `git config core.hooksPath .githooks` first.
