# Contributing to DateRoom

These rules are identical in all three repos — `frontend`, `mobile` and `backend` — apart from the last section, which covers each repo's own commands. If you change a rule, change it in all three.

**Why they exist.** Every commit on `main` reaches users: web and backend deploy automatically, and mobile store builds are cut from it. Until December 2026, code went straight to `main` without review and was live within minutes. These rules make `main` change only through a pull request that someone else has looked at, and make every deploy traceable to a commit.

## 1. Branches (Gitflow)

| Branch | What it is | How it changes | What it deploys |
| --- | --- | --- | --- |
| `main` | Production | PR from `develop`, `release/*` or `hotfix/*` | Web to Vercel production; backend to Railway; mobile store builds are cut from it |
| `develop` | The next release | PR from a work branch | Web to a Vercel preview only; nothing else |
| Work branches (`feat/…`, `fix/…`, see §2) | One piece of work | You | Nothing (web gets a preview link on the PR) |
| `release/x.y.z` | A release being frozen for the stores | Cut from `develop` | Nothing until it merges into `main` |
| `hotfix/…` | An urgent fix to production | Cut from `main` | Production, once merged |

**Everyday work:** branch from `develop`, open a PR into `develop`.

**Shipping:**
- Web and backend: open a PR from `develop` into `main`. Merging it deploys.
- Mobile: cut `release/x.y.z` from `develop`, bump the version there, build both stores from it, then PR it into `main`. `develop` keeps moving while the stores review the frozen build.
- Tag the merge commit on `main` (§5), then PR `main` back into `develop` if the release branch picked up fixes.

**Production is broken:** branch `hotfix/…` from `main`, PR it into `main`, then PR `main` back into `develop` so the fix isn't lost.

**Never:**
- push to `main` or `develop` directly, or force-push them;
- deploy from your own machine (`railway up`, `vercel --prod`). A deploy that didn't come from `main` can't be traced back to a commit. In December 2026 that left the live API unable to say which version it was running.

## 2. Naming branches

`<type>/<what-it-does>` — lowercase, words joined by hyphens, under 60 characters.

| Type | Use for | Example |
| --- | --- | --- |
| `feat` | Something users can now do | `feat/squad-night-size` |
| `fix` | Something that was broken | `fix/android-video-to-web` |
| `perf` | Faster or lighter, same behaviour | `perf/room-boot` |
| `refactor` | Restructured, same behaviour | `refactor/call-corner-layer` |
| `test` | Tests only | `test/game-audit` |
| `docs` | Documentation only | `docs/deploy-steps` |
| `ci` | CI, hooks and tooling | `ci/mobile-tests` |
| `chore` | Dependencies, config, housekeeping | `chore/bump-livekit` |
| `release` | A versioned release (mobile) | `release/1.1.2` |
| `hotfix` | An urgent production fix | `hotfix/watch-test-prefix` |

Not allowed: personal or tool prefixes (`local/`, `claude/`, `session/`, your name), dates, or a bare ticket number.

## 3. Commits and pull request titles

PR titles follow [Conventional Commits](https://www.conventionalcommits.org). Work branches are squash-merged, so the PR title becomes the commit on `develop`.

```
<type>(<scope>): <summary>
```

- **type** — the same list as branches, except `release` and `hotfix` (a hotfix is usually a `fix`).
- **scope** (optional) — the area: `room`, `call`, `squad`, `games`, `watch`, `music`, `auth`, `billing`, `chaperon`, `landing`, `i18n`, `api`, `deps`, `ci`, `release`.
- **summary** — imperative mood, no full stop, under about 70 characters. Say what changes for the user where you can.
- **Breaking change** — add `!` (`feat(api)!: …`) and explain under `BREAKING CHANGE:` in the body.

```
fix(call): publish vp8 on android so web can decode it
feat(squad): let any member start a smaller night
chore(release): 1.1.2
```

The body explains **why**: what was wrong, how it showed up, and how you know the fix works. Quote the bug report if there is one.

## 4. Pull requests

- **One concern per PR.** Small PRs get reviewed; large ones get skimmed.
- **Fill in the template:** what and why, how you tested it, screenshots or a recording for anything visible, and which platforms you tested.
- **Get a second pair of eyes.** Ask a teammate to review before you merge; anyone on the team can approve. GitHub doesn't force this, so it's on each of us: merging your own PR without anyone looking is the exception (production is down and nobody's around), and you say so in the PR.
- **CI must be green.** Fix or delete a red test (and say why) — never leave one red on `develop` or `main`. A red test stops the backend from deploying.
- **Merge method:** *Squash and merge* for work branches into `develop`. *Create a merge commit* for `develop`, `release/*` and `hotfix/*` into `main`, and for back-merges, so the history shows exactly what shipped.
- Branches are deleted automatically after merging.

## 5. Versions and releases

- [Semantic Versioning](https://semver.org): `MAJOR.MINOR.PATCH`. Patch for fixes only, minor for new behaviour, major for breaking changes or a redesign.
- Tag every merge into `main`: `v1.4.0`. Mobile tags carry the build number too: `v1.1.1+24`.
- **Mobile versions** live in `apps/mobile/pubspec.yaml` as `x.y.z+N`:
  - `N` goes up by one for every build uploaded to either store and is never reused. One number means one binary, on both platforms.
  - Once Apple approves `x.y.z`, that version is closed. The next submission needs a new `x.y.z`, or Apple rejects the upload.
  - Build both stores from the head of `release/x.y.z`, so the iOS and Android builds that share a number are the same code.

## 6. Naming in code

Follow each language's standard style; these are the house rules on top.

| | Dart (mobile) | TypeScript (web) | Python (backend) |
| --- | --- | --- | --- |
| Files | `snake_case.dart` | Components `PascalCase.tsx`; everything else `camelCase.ts` | `snake_case.py` |
| Types and classes | `UpperCamelCase` | `PascalCase` | `PascalCase` |
| Functions and variables | `lowerCamelCase` | `camelCase`; hooks `useThing` | `snake_case` |
| Constants | `lowerCamelCase`; app-wide ones `kThing` | `UPPER_SNAKE_CASE` | `UPPER_SNAKE_CASE` |
| Private | `_leading` | not exported | `_leading` |
| Tests | `test/…_test.dart`, named for the behaviour | `Thing.test.ts(x)` beside the file | `tests/unit/test_thing.py` |

Across the three repos:

- **One concept, one name.** If the API calls it `seats_tonight`, web and mobile both call it `seatsTonight` — never `nightSize` in one place and `seats` in another.
- **Wire names never change for display.** JSON keys, event types and activity ids are `snake_case` and stay put. Rename the label the user sees, not the id (`heads_up` is shown as "Clue Me In").
- **API paths** are `/v1/<resource>`, plural, kebab-case: `/v1/rooms/{id}/join-requests`.
- **Database** tables are plural `snake_case`; migrations are `00NN_what_changed.py`.
- **UK spelling** in user-facing text, comments and docs.

## 7. How this is enforced

- **Every PR is checked** by the `Conventions` workflow: branch name, PR title, and whether the PR targets the right branch. It fails with the rule it broke and a link here.
- **Direct pushes are flagged.** A push to `main` or `develop` that didn't come from a merged PR fails the same workflow on that commit.
- **Your machine stops you first.** A pre-push hook refuses pushes to `main` and `develop` and badly named branches. Turn it on once per clone:
  ```
  git config core.hooksPath .githooks
  ```
- **GitHub refuses direct pushes and red merges** where it can. On a public repo, branch protection makes `main` and `develop` accept only pull requests with green CI. It does not require an approval (see §4). GitHub's free plan has no branch protection for private repos, so on those the checks above flag a violation but can't stop it.
- **AI agents** (Claude Code and others) read `CLAUDE.md`, which points here. They follow the same rules: a work branch, a PR, and never merging their own work.

## 8. This repo: frontend

**Setup:** Node 22 (`nvm use 22`), then `npm ci`, then `git config core.hooksPath .githooks`.

**Before opening a PR** — CI runs the same:

```
npm run typecheck   # never bare `npx tsc --noEmit`: it checks nothing (see CLAUDE.md)
npm test
npm run build
npm run lint        # advisory in CI: errors must be fixed, warnings are a known backlog
```

**Deploys:** Vercel. `main` deploys to production (dateroom.io). `develop` and every PR get a preview link, posted on the PR. Never run `vercel --prod`.

**Translations:** a user-facing string goes into all four locales — `en`, `fr`, `ar` and `ar-MA` in `src/i18n/locales/`. A string that exists only in `en.json` shows English to every French and Arabic visitor; that is how Landing v2 shipped in English only.
