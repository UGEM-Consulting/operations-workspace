# Deploys: wait for checks, check after, record the release

`dev` deploys to staging and `main` to production by themselves: Render deploys the API, Vercel the web. Three small
pieces make that safer. Nothing here deploys, signs in or sends alerts; a problem shows as a red run in GitHub Actions.

| Piece | Where | Set up by |
| --- | --- | --- |
| 1. Production deploys only after CI passes | Render and Vercel dashboards | You (steps below) |
| 2. A check after each deploy | `.github/workflows/after-deploy.yml` | Four repository variables (below) |
| 3. A release record for each production release | `.github/workflows/release-record.yml` | Nothing: it uses the built-in token |

## 1. Production deploys only after CI passes

CI runs on every push to every branch (since Dec 29, 2026: the repository is public, where the minutes are free). If GitHub ever
starts no checks or ends them as failed within seconds, as it did on Dec 28 and 29 when billing blocked it, production waits: don't
merge to `main` until `dev`'s newest run has started and passed.

**Do this only once the change that brought this page is on `main`.** Before it, CI's dependency audit ended as a failed
check on every commit (it was report-only at the job level), and Render's option below never deploys a commit with a
failed check.

### Render (production API service)

Source: [Render › Deploys › Automatic deploys](https://render.com/docs/deploys) ("Configuring auto-deploys", "Integrating with CI").

1. In the Render Dashboard, open the **production** API service and its **Settings** page.
2. Under **Auto-Deploy**, choose **After CI Checks Pass** (the other choices are *On Commit* and *Off*). Save.
3. Once it exists, do the same for the **production nightly copy** job (section 4 below): it holds a sign-in that reads the whole database.

What it does, from Render's page: Render waits for the new commit's CI checks to complete and deploys only if *all* of them
pass (a GitHub check passes when it ends as success, neutral or skipped). It does not deploy when one check fails or when
the commit has no checks at all. It can't be limited to chosen checks: every check on the commit counts, which is why the
after-deploy check and the release record start when CI finishes rather than on the push (see below).

If a deploy was held back (a check failed), fix it and push again, or deploy that commit by hand from the service's page
(**Manual Deploy**) once you've decided it's safe.

**Staging: keep *On Commit*.** The after-deploy check and the release record run as checks on the newest `dev` commit (a
run started when CI finishes belongs to the default branch, which is `dev`). If the staging service waited for checks, it
would wait for the staging after-deploy check, which waits for the deploy: the deploy would never happen. Staging deploying
a commit whose CI failed is the cheaper risk, and the after-deploy check still says so.

`render.yaml` is an optional blueprint and isn't synced; its `autoDeployTrigger: off` changes nothing on the live services.
If it is ever applied, the matching value is `autoDeployTrigger: checksPass` ([Blueprint spec](https://render.com/docs/blueprint-spec)).

### Vercel (production web)

Source: [Vercel › Deployment Checks](https://vercel.com/docs/deployment-checks).

1. Open the project's **Settings › Build and Deployment**, section **Deployment Checks**.
2. Check that automatic aliasing for production is on (**Settings › Environments › Production**); GitHub checks need it.
3. Click **Add Checks**, choose **GitHub**, and select these GitHub Actions checks:
   - `Typecheck, lint, unit tests, build`
   - `API integration tests (PostgreSQL, shard 1/4)`, `… shard 2/4`, `… shard 3/4`, `… shard 4/4`

   Don't select `Analyze (javascript-typescript)` (CodeQL): since Dec 25, 2026 it is skipped while the repository is
   private (see the comment in `.github/workflows/codeql.yml`). If it was selected before, remove it. Select it again only
   when the scan is back.

   Leave out the dependency audit and the unused-code report (reports only) and the after-deploy check.

What it does, from Vercel's page: Vercel still builds the production deployment but holds it, without assigning it to the
production domains, until every selected check has passed. **Force Promote** on the deployment's page skips the wait when
you need to. It is described for production only, so staging (`dev`) deploys as before. A check is chosen by its job
name: if a CI job is renamed, update its Deployment Check.

## 2. The check after each deploy

`after-deploy.yml` starts when CI finishes for a push to `dev` (staging) or `main` (production), then:

1. polls the API's `/api/health` for up to 15 minutes until it answers `ok` with this commit's short id (`commit`, from
   Render's built-in `RENDER_GIT_COMMIT`; an API without it can only be checked as healthy, with a warning);
2. checks the web's sign-in page (`/login`) loads, retrying for up to 5 minutes while Vercel finishes.

It fails with a clear message when either doesn't, and calls no other route, never signs in and sends no alerts. A newer
push to the same branch cancels the older run. Until the variables below are set it only notes that and passes.

Add these in GitHub: **Settings › Secrets and variables › Actions › Variables › New repository variable**. Origins only:
`https://`, no path, no trailing slash.

| Variable | Value |
| --- | --- |
| `STAGING_API_URL` | The staging Render API origin (the staging web's `API_BASE_URL`) |
| `STAGING_WEB_URL` | `https://staging-workspace.ugemconsulting.com` |
| `PRODUCTION_API_URL` | The production Render API origin (the production web's `API_BASE_URL`) |
| `PRODUCTION_WEB_URL` | `https://workspace.ugemconsulting.com` |

Optional, a **secret** (Secrets tab, not Variables): `STAGING_VERCEL_BYPASS`, a Vercel *Protection Bypass for Automation*
secret, needed while Vercel Deployment Protection covers the staging site (the sign-in page then redirects to a Vercel sign-in, 302, or answers 401). It is
sent only to the staging web, as the `x-vercel-protection-bypass` header
([Vercel › Protection Bypass for Automation](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/protection-bypass-automation)).

## 3. The release record

`release-record.yml` starts when CI finishes for a push to `main` and creates a GitHub release (the repository's
**Releases** page) tagged `release-<commit date>-<short commit>`, for example `release-2026-12-17-f54ecd3`. Its notes are
`npm run release:list -- <previous release> <this commit> --record`: commits, new migrations, whether the API and web
change, and deploy notes. The first record starts from `main`'s previous commit. It uses only the built-in `GITHUB_TOKEN`
with `contents: write`; a re-run finds the tag already there and stops. It records the release whatever CI's result,
because `main` moved either way.

## 4. The nightly copy of the database

A separate Render job copies the production database at 08:00 UTC, 3 AM Eastern in winter and 4 AM in summer (section 97; docs/backups/setup.md). A deploy that
changes tables while it runs may fail and has to be run again, so don't merge to `main` around then. **Before upgrading the
database,** raise `PG_MAJOR` in `apps/api/backup.Dockerfile` and let the job build: its tools refuse a newer database.
