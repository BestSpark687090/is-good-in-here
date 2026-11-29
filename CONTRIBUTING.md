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

1. a PR is merged into `main` (the checks have to be green)
2. a maintainer adds the DNS record by hand in the Cloudflare dashboard for `is-good-in.here`, matching the file in `domains/`
3. it can take a bit for the name to actually resolve everywhere

for a `URL` record, add a proxied `AAAA 100::` record plus a Single Redirect rule. Cloudflare's free plan only allows a handful of those, so prefer CNAME when you can. `config/limits.json` has the cap the checks use.

### the root domain

`config/root.json` is a reference for the `@` and `www` records (the landing page on GitHub Pages). add those by hand in Cloudflare after deleting the old Namecheap parking records (`A @` and `CNAME www`). then in the repo's Settings → Pages set the custom domain to `is-good-in.here`.

### issue requests

the form adds the `subdomain-request` label. the bot checks it and comments. add the `approved` label and it opens a PR for you. PRs opened by the bot don't trigger the checks on their own (GitHub rule), so give it a quick look and merge. after the merge, add the DNS record by hand like any other request.

### abuse

delete the file in a PR (maintainers skip the owner check) and merge, then delete the record in Cloudflare too.
