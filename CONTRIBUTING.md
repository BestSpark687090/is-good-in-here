# contributing

## registering a name

see the [README](README.md#how-to-get-one). short version: add `domains/<name>.json`, open a PR, wait for green checks.

before you open the PR you can run the same checks yourself:

```sh
npm ci
npm test          # validator tests
npm run validate  # schema + rules on every file in domains/
```

### what the PR checks look at

- the file is valid JSON and matches [`schema/domain.schema.json`](schema/domain.schema.json)
- the file name is lowercase, a valid DNS name, and not reserved
- the records make sense: public IPs only, CNAME alone, URL not mixed with A/AAAA/CNAME, `proxied` only on A/AAAA/CNAME
- no duplicates
- **you only touch your own files**: new files need `owner.github` = you, edits and deletes need the file to already be yours
- PRs from non-maintainers can only change files in `domains/`

if a check fails, open the **Details** link on the check, it says exactly what's wrong.

## improving the repo itself

PRs that change the scripts, workflows, site or docs are welcome too, but a maintainer has to merge them (the owner check blocks them for everyone else on purpose).

## maintainers

### how a merge goes live

1. a PR is merged into `main`
2. **Deploy DNS** (`.github/workflows/deploy.yml`) runs `scripts/sync.js --apply`
3. the sync reads every record in the Cloudflare zone and only creates, updates or deletes records whose comment starts with `igih:managed`. anything else in the zone is never touched
4. if a name someone wants already has records the repo doesn't own, that name is skipped and the run is marked failed so you notice. nothing gets overwritten
5. if a run would delete more than 25% of the managed records, it stops unless you run it with `--force`
6. URL redirects use a proxied `AAAA 100::` record plus a Single Redirect rule with the description `igih:redirect <name>`. other redirect rules in the zone are kept as they are

### secrets (Settings → Secrets and variables → Actions)

| secret | value |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | a token scoped to **this zone only** (see below) |
| `ZONE_ID` | the zone id for `is-good-in.here` (Cloudflare dashboard → the domain → Overview, right side) |

both live in the `production` environment used by the deploy job. you can require a reviewer on that environment if you want a second click before DNS changes.

**the token** (My Profile → API Tokens → Create Token → Custom token):

- Permissions: `Zone` · `DNS` · `Edit`, plus `Zone` · `Single Redirect` · `Edit` (only needed for `URL` records)
- Zone Resources: `Include` · `Specific zone` · `is-good-in.here`
- nothing else. no account permissions, no other zones

### running the sync by hand

```sh
CLOUDFLARE_API_TOKEN=... ZONE_ID=... node scripts/sync.js          # dry run, prints the plan
CLOUDFLARE_API_TOKEN=... ZONE_ID=... node scripts/sync.js --apply  # actually do it
```

or run **Deploy DNS** from the Actions tab with "Dry run" ticked.

### the root domain

`config/root.json` holds the `@` and `www` records (the landing page on GitHub Pages). it's off until the old Namecheap parking records (`A @` and `CNAME www`) are deleted in Cloudflare, since the sync won't touch records it doesn't own. then set `"enabled": true`, and in the repo's Settings → Pages set the custom domain to `is-good-in.here`.

### issue requests

the form adds the `subdomain-request` label. the bot checks it and comments. add the `approved` label and it opens a PR for you. PRs opened by the bot don't trigger the checks on their own (GitHub rule), so give it a quick look and merge.

### abuse

delete the file in a PR (maintainers skip the owner check) and merge. the record is gone within a couple minutes. for anything urgent, delete the record in Cloudflare too.
