#!/usr/bin/env node
"use strict";
/* Sync domains/*.json (+ config/root.json) to Cloudflare DNS.
   - Only records whose comment starts with "igih:managed" are ever updated or deleted.
   - If a name already has records this script doesn't own (and they'd clash), that name is skipped, never overwritten.
   - URL redirects = a proxied AAAA 100:: record + a Single Redirect rule tagged "igih:redirect".
   Usage: CLOUDFLARE_API_TOKEN=... ZONE_ID=... node scripts/sync.js [--apply] [--force]
   Without --apply it's a dry run: it reads the zone and prints the plan, changing nothing. */
const path = require("path");
const { loadAll, readJson, ROOT, DOMAIN } = require("./lib");

const APPLY = process.argv.includes("--apply");
const FORCE = process.argv.includes("--force");
const TOKEN = process.env.CLOUDFLARE_API_TOKEN;
const ZONE = process.env.ZONE_ID;
const TAG = "igih:managed";
const RTAG = "igih:redirect";
const API = "https://api.cloudflare.com/client/v4";

async function cf(method, p, body) {
  const r = await fetch(API + p, { method, headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.success === false) {
    const e = new Error(`${method} ${p.replace(ZONE, "<zone>")} -> ${r.status} ${(j.errors || []).map((x) => `${x.code} ${x.message}`).join("; ")}`);
    e.status = r.status;
    throw e;
  }
  return j;
}
const unquote = (s) => (/^".*"$/s.test(s) ? s.slice(1, -1).replace(/" "/g, "") : s);
const norm = (type, content) => (type === "TXT" ? unquote(String(content)) : String(content).toLowerCase().replace(/\.$/, ""));
const keyOf = (r) => `${r.type}|${r.name.toLowerCase()}|${norm(r.type, r.content)}|${r.type === "MX" ? r.priority : ""}`;

function desiredRecords(domains) {
  const out = [];
  const add = (label, fqdn, d, owner) => {
    const comment = `${TAG} ${label}${owner ? ` @${owner}` : ""}`.slice(0, 100);
    const px = d.proxied === true;
    for (const ip of d.A || []) out.push({ type: "A", name: fqdn, content: ip, proxied: px, comment });
    for (const ip of d.AAAA || []) out.push({ type: "AAAA", name: fqdn, content: ip, proxied: px, comment });
    if (d.CNAME) out.push({ type: "CNAME", name: fqdn, content: d.CNAME, proxied: px, comment });
    for (const t of d.TXT || []) out.push({ type: "TXT", name: fqdn, content: t, proxied: false, comment });
    for (const m of d.MX || []) out.push({ type: "MX", name: fqdn, content: m.target, priority: m.priority, proxied: false, comment });
    if (d.URL) out.push({ type: "AAAA", name: fqdn, content: "100::", proxied: true, comment });
  };
  for (const d of domains.values()) add(d.label, `${d.label}.${DOMAIN}`, { ...d.records, proxied: d.records.proxied }, d.owner);
  const root = readJson(path.join(ROOT, "config/root.json"));
  if (root.enabled) {
    for (const [name, r] of Object.entries(root.records)) {
      const fqdn = name === "@" ? DOMAIN : `${name}.${DOMAIN}`;
      add(name === "@" ? "root" : name, fqdn, { A: r.A, AAAA: r.AAAA, CNAME: r.CNAME, TXT: r.TXT, MX: (r.MX || []).map((m) => (typeof m === "string" ? { target: m, priority: 10 } : m)), proxied: r.proxied }, null);
    }
  }
  return out;
}

function desiredRedirects(domains) {
  return [...domains.values()].filter((d) => d.records.URL).sort((a, b) => a.label.localeCompare(b.label)).map((d) => ({
    description: `${RTAG} ${d.label}`,
    expression: `(http.host eq "${d.label}.${DOMAIN}")`,
    action: "redirect",
    enabled: true,
    action_parameters: { from_value: { status_code: 301, target_url: { value: d.records.URL }, preserve_query_string: false } },
  }));
}

function clashes(want, have) {
  // DNS: CNAME can't share a name with anything. A/AAAA/CNAME all decide where the name points, so we never
  // mix ours with someone else's. Otherwise only the same type clashes (we never merge with foreign records).
  if (want.type === "CNAME" || have.type === "CNAME") return true;
  const addr = new Set(["A", "AAAA"]);
  if (addr.has(want.type) && addr.has(have.type)) return true;
  return want.type === have.type;
}

async function main() {
  const { domains, errors } = loadAll();
  if (errors.length) { console.error("Fix these first:\n" + errors.map((e) => `  - ${e}`).join("\n")); process.exit(1); }
  if (!TOKEN || !ZONE) { console.error("Set CLOUDFLARE_API_TOKEN and ZONE_ID."); process.exit(1); }

  const zone = (await cf("GET", `/zones/${ZONE}`)).result;
  if (zone.name !== DOMAIN) { console.error(`ZONE_ID is for ${zone.name}, expected ${DOMAIN}. Stopping.`); process.exit(1); }

  const existing = [];
  for (let page = 1; ; page++) {
    const j = await cf("GET", `/zones/${ZONE}/dns_records?per_page=500&page=${page}`);
    existing.push(...j.result);
    if (page >= (j.result_info?.total_pages || 1)) break;
  }
  const managed = existing.filter((r) => String(r.comment || "").startsWith(TAG));
  const foreign = existing.filter((r) => !String(r.comment || "").startsWith(TAG));
  const want = desiredRecords(domains);

  // names we must skip because someone else's records live there
  const skipped = new Map();
  for (const w of want) {
    const hit = foreign.find((f) => f.name.toLowerCase() === w.name.toLowerCase() && clashes(w, f));
    if (hit) skipped.set(w.name.toLowerCase(), `${hit.type} record not managed by this repo`);
  }
  const wantOk = want.filter((w) => !skipped.has(w.name.toLowerCase()));
  const managedByKey = new Map(managed.map((r) => [keyOf(r), r]));
  const plan = { create: [], update: [], delete: [] };
  const keep = new Set();
  for (const w of wantOk) {
    const k = keyOf(w);
    const have = managedByKey.get(k);
    if (!have) plan.create.push(w);
    else {
      keep.add(have.id);
      if (Boolean(have.proxied) !== Boolean(w.proxied) || have.comment !== w.comment) plan.update.push({ id: have.id, ...w });
    }
  }
  for (const r of managed) if (!keep.has(r.id) && !skipped.has(r.name.toLowerCase())) plan.delete.push(r);

  // redirects
  let rplan = null;
  const wantRules = desiredRedirects(domains).filter((r) => !skipped.has(r.expression.match(/"(.+)"/)[1]));
  try {
    let ep = null;
    try { ep = (await cf("GET", `/zones/${ZONE}/rulesets/phases/http_request_dynamic_redirect/entrypoint`)).result; } catch (e) { if (e.status !== 404) throw e; }
    const rules = (ep && ep.rules) || [];
    const ours = rules.filter((r) => String(r.description || "").startsWith(RTAG));
    const others = rules.filter((r) => !String(r.description || "").startsWith(RTAG));
    const sig = (list) => JSON.stringify(list.map((r) => [r.description, r.expression, r.action_parameters?.from_value?.target_url?.value, r.action_parameters?.from_value?.status_code]));
    rplan = { changed: sig(ours) !== sig(wantRules), ours: ours.length, want: wantRules.length, others: others.map(({ id, ref, version, last_updated, ...r }) => ({ ...r, ...(ref ? { ref } : {}) })) };
  } catch (e) {
    rplan = { error: e.message };
  }

  // report
  const fmt = (r) => `${r.type.padEnd(5)} ${r.name} -> ${r.type === "TXT" ? JSON.stringify(norm("TXT", r.content)).slice(0, 60) : r.content}${r.type === "MX" ? ` (pri ${r.priority})` : ""}${r.proxied ? " [proxied]" : ""}`;
  console.log(`${APPLY ? "APPLY" : "DRY RUN"} · zone ${zone.name} (${zone.status}) · ${domains.size} domain file(s)`);
  console.log(`existing records: ${existing.length} (${managed.length} managed by this repo, ${foreign.length} left alone)`);
  for (const [n, why] of skipped) console.log(`! skip ${n}: ${why}`);
  for (const r of plan.create) console.log(`+ create ${fmt(r)}`);
  for (const r of plan.update) console.log(`~ update ${fmt(r)}`);
  for (const r of plan.delete) console.log(`- delete ${fmt(r)}`);
  if (rplan.error) console.log(`! redirects: couldn't read rules (${rplan.error}). Token needs Zone > Single Redirect > Edit for URL records.`);
  else console.log(`redirect rules: ${rplan.ours} ours now, ${rplan.want} wanted, ${rplan.others.length} other rule(s) left alone${rplan.changed ? " -> will update" : " (no change)"}`);
  if (!plan.create.length && !plan.update.length && !plan.delete.length && !rplan.changed) console.log("nothing to do");

  if (managed.length >= 10 && plan.delete.length > managed.length * 0.25 && !FORCE) {
    console.error(`Refusing to delete ${plan.delete.length} of ${managed.length} managed records without --force (safety stop).`);
    process.exit(1);
  }
  if (!APPLY) { if (skipped.size) process.exitCode = 2; return; }
  if (rplan.error && wantRules.length) { console.error("Stopping: there are URL redirects but the token can't manage redirect rules."); process.exit(1); }

  for (const r of plan.delete) await cf("DELETE", `/zones/${ZONE}/dns_records/${r.id}`);
  for (const r of plan.update) await cf("PATCH", `/zones/${ZONE}/dns_records/${r.id}`, { proxied: r.proxied, comment: r.comment });
  for (const r of plan.create) {
    const body = { type: r.type, name: r.name, content: r.content, ttl: 1, proxied: r.proxied, comment: r.comment };
    if (r.type === "MX") body.priority = r.priority;
    await cf("POST", `/zones/${ZONE}/dns_records`, body);
  }
  if (rplan.changed && !rplan.error) {
    await cf("PUT", `/zones/${ZONE}/rulesets/phases/http_request_dynamic_redirect/entrypoint`, { rules: [...rplan.others, ...wantRules] });
  }
  console.log(`done: ${plan.create.length} created, ${plan.update.length} updated, ${plan.delete.length} deleted${rplan.changed && !rplan.error ? ", redirect rules updated" : ""}`);
  if (skipped.size) { console.error(`${skipped.size} name(s) skipped because of records this repo doesn't own. A maintainer needs to look at them.`); process.exitCode = 2; }
}

main().catch((e) => { console.error(e.message); process.exit(1); });
