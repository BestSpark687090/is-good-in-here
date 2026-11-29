#!/usr/bin/env node
"use strict";
/* Build the landing page into _site/ with a public list of names (no emails). */
const fs = require("fs");
const path = require("path");
const { loadAll, ROOT, DOMAIN, RESERVED } = require("./lib");
const out = path.join(ROOT, "_site");
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(ROOT, "site"), out, { recursive: true });
const { domains } = loadAll();
const list = [...domains.values()].map((d) => ({
  name: `${d.label}.${DOMAIN}`,
  owner: d.owner,
  type: Object.entries(d.records).filter(([k, v]) => k !== "proxied" && (Array.isArray(v) ? v.length : v)).map(([k]) => k)[0] || "",
})).sort((a, b) => a.name.localeCompare(b.name));
fs.writeFileSync(path.join(out, "domains.json"), JSON.stringify({ updated: new Date().toISOString(), count: list.length, domains: list }));
fs.writeFileSync(path.join(out, "reserved.json"), JSON.stringify({ names: [...RESERVED].filter((n) => /^[a-z0-9-]+$/.test(n)) }));
console.log(`built _site with ${list.length} name(s)`);
