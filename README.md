# is-good-in.here

free subdomains. like `yourname.is-good-in.here`. one pull request and it's yours, no catch.

point it at your GitHub Pages, Vercel, Netlify, your own server, or just forward it somewhere.

> check if a name's free on **[is-good-in.here](https://is-good-in.here)**

---

## how to get one

1. **fork this repo** (the Fork button, top right)
2. **make a file** in `domains/` called `yourname.json` (lowercase, that's your subdomain)
3. **put this in it**, with your GitHub username and where it should point:

   ```json
   {
     "owner": { "github": "yourname" },
     "records": { "CNAME": "yourname.github.io" }
   }
   ```

4. **open a pull request.** the checks run on their own. if they're green, a maintainer merges it
5. **done.** it goes live a couple minutes after the merge (DNS can take a bit longer to reach everyone)

don't wanna mess with PRs? [fill in the form instead](../../issues/new?template=register.yml). it's slower because a maintainer has to approve it first.

## what can it point at?

| you're using | put this in `records` |
| --- | --- |
| GitHub Pages | `"CNAME": "yourname.github.io"` |
| Vercel / Netlify / Render / etc. | `"CNAME": "whatever-they-tell-you.com"` |
| your own server | `"A": ["1.2.3.4"]` and/or `"AAAA": ["2001:db8::1"]` |
| just forward it | `"URL": "https://your-real-site.com"` |
| email | `"MX": [{ "target": "mx.provider.com", "priority": 10 }]` |
| verification stuff | `"TXT": ["some-verification=abc123"]` |

more stuff you can add:

```json
{
  "owner": {
    "github": "yourname",
    "email": "optional@example.com",
    "discord": "optional"
  },
  "description": "my portfolio",
  "proxied": false,
  "records": {
    "A": ["1.2.3.4"],
    "TXT": ["hello"]
  }
}
```

- `proxied: true` puts it behind Cloudflare (orange cloud). only works with A, AAAA and CNAME. leave it off if you're not sure (GitHub Pages and Vercel want it off)
- `CNAME` can't be mixed with anything else (that's a DNS rule, not ours). need TXT too? use A/AAAA
- `URL` can't be mixed with A, AAAA or CNAME. there's only room for a few of these, so use CNAME if you can
- want `blog.yourname.is-good-in.here`? make `domains/blog.yourname.json`. you have to own `yourname` first
- everything in your file is **public**, including the email if you add one

## rules (short version)

- the file has to be yours: `owner.github` = the account opening the PR. you can only edit or delete your own files
- max 5 names per person
- some names are reserved (`www`, `mail`, `api`, `admin` and more, see [`config/reserved.json`](config/reserved.json))
- your site should actually be up. empty or parked names may get removed
- no phishing, malware, scams or illegal stuff. full [terms here](TERMS.md). we remove stuff that breaks them, no warning

## changing or giving it up

edit or delete your file in a new PR. same checks, only you can do it.

## for maintainers

see [CONTRIBUTING.md](CONTRIBUTING.md#maintainers) for how the deploy works, secrets, and running the sync by hand.

---

made by [c00lkiddtech](https://c00lkiddtech.live). inspired by [is-a.dev](https://github.com/is-a-dev/register) (MIT), but the code here is our own.
