"use strict";
/* Shared loading + validation for is-good-in.here. No dependencies (Node 20+). */
const fs = require("fs");
const path = require("path");
const net = require("net");

const ROOT = path.resolve(__dirname, "..");
const DOMAIN = "is-good-in.here";
const DOMAINS_DIR = process.env.DOMAINS_DIR ? path.resolve(process.env.DOMAINS_DIR) : path.join(ROOT, "domains");
const readJson = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const RESERVED = new Set(readJson(path.join(ROOT, "config/reserved.json")).names.map((n) => n.toLowerCase()));
const LIMITS = readJson(path.join(ROOT, "config/limits.json"));
const MAINTAINERS = new Set(readJson(path.join(ROOT, "config/maintainers.json")).users.map((u) => u.toLowerCase()));

const LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const HOST_RE = /^(?=.{1,253}\.?$)(?:[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}\.?$/i;
const GH_USER_RE = /^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){0,38}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RECORD_TYPES = ["A", "AAAA", "CNAME", "TXT", "MX", "URL"];
const TOP_KEYS = new Set(["$schema", "owner", "description", "records", "proxied"]);
const OWNER_KEYS = new Set(["github", "email", "discord"]);

function isPublicIPv4(ip) {
  if (net.isIPv4(ip) !== true) return false;
  const [a, b] = ip.split(".").map(Number);
  if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
  if (a === 100 && b >= 64 && b <= 127) return false;
  if (a === 169 && b === 254) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 168) return false;
  if (a === 192 && b === 0) return false;
  if (a === 198 && (b === 18 || b === 19)) return false;
  return true;
}
function isPublicIPv6(ip) {
  if (!net.isIPv6(ip)) return false;
  const l = ip.toLowerCase();
  if (l === "::" || l === "::1") return false;
  if (/^f[cd]/.test(l) || /^fe[89ab]/.test(l) || /^ff/.test(l) || /^2001:db8/.test(l) || /^::ffff:/.test(l)) return false;
  return true;
}
const asArray = (v) => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);

/** Validate one parsed domain file. Returns { errors: [], normalized } */
function validateDomain(label, data) {
  const errors = [];
  const err = (m) => errors.push(`${label}.json: ${m}`);
  if (!data || typeof data !== "object" || Array.isArray(data)) return { errors: [`${label}.json: must be a JSON object`] };
  for (const k of Object.keys(data)) if (!TOP_KEYS.has(k)) err(`unknown key "${k}"`);

  // name
  const parts = label.split(".");
  if (label !== label.toLowerCase()) err("file name must be lowercase");
  if (parts.length > 2) err("only one level of nesting is allowed (like blog.alice)");
  for (const p of parts) if (!LABEL_RE.test(p)) err(`"${p}" isn't a valid name (a-z, 0-9 and dashes, max 63, no dash at the ends)`);
  if (/^xn--/.test(parts[parts.length - 1])) err("punycode names aren't allowed");
  for (const p of parts) if (RESERVED.has(p)) err(`"${p}" is reserved`);

  // owner
  const o = data.owner;
  if (!o || typeof o !== "object" || Array.isArray(o)) err('"owner" is required and must be an object');
  else {
    for (const k of Object.keys(o)) if (!OWNER_KEYS.has(k)) err(`unknown owner key "${k}"`);
    if (typeof o.github !== "string" || !GH_USER_RE.test(o.github)) err('"owner.github" must be your GitHub username');
    if (o.email !== undefined && (typeof o.email !== "string" || !EMAIL_RE.test(o.email))) err('"owner.email" must be an email address');
    if (o.discord !== undefined && (typeof o.discord !== "string" || o.discord.length > 64)) err('"owner.discord" must be a short string');
  }
  if (data.description !== undefined && (typeof data.description !== "string" || data.description.length > 200)) err('"description" must be a string up to 200 characters');
  if (data.proxied !== undefined && typeof data.proxied !== "boolean") err('"proxied" must be true or false');

  // records
  const r = data.records;
  const out = { A: [], AAAA: [], CNAME: null, TXT: [], MX: [], URL: null };
  if (!r || typeof r !== "object" || Array.isArray(r)) { err('"records" is required and must be an object'); return { errors }; }
  const types = Object.keys(r);
  for (const t of types) if (!RECORD_TYPES.includes(t)) err(`unknown record type "${t}" (allowed: ${RECORD_TYPES.join(", ")})`);
  if (!types.some((t) => RECORD_TYPES.includes(t))) err("add at least one record");

  for (const ip of asArray(r.A)) { if (typeof ip !== "string" || !isPublicIPv4(ip)) err(`A "${ip}" must be a public IPv4 address`); else out.A.push(ip); }
  for (const ip of asArray(r.AAAA)) { if (typeof ip !== "string" || !isPublicIPv6(ip)) err(`AAAA "${ip}" must be a public IPv6 address`); else out.AAAA.push(ip.toLowerCase()); }
  if (r.CNAME !== undefined) {
    const c = typeof r.CNAME === "string" ? r.CNAME.toLowerCase().replace(/\.$/, "") : "";
    if (!c || !HOST_RE.test(c)) err('CNAME must be one hostname, like "alice.github.io"');
    else if (c === DOMAIN) err("CNAME can't point at the root domain");
    else if (c === `${label}.${DOMAIN}`) err("CNAME can't point at itself");
    else out.CNAME = c;
  }
  for (const t of asArray(r.TXT)) {
    if (typeof t !== "string" || !t.length || t.length > LIMITS.maxTxtLength) err(`TXT values must be strings of 1-${LIMITS.maxTxtLength} characters`);
    else out.TXT.push(t);
  }
  for (const m of asArray(r.MX)) {
    const target = typeof m === "string" ? m : m && m.target;
    const priority = typeof m === "object" && m && m.priority !== undefined ? m.priority : 10;
    if (typeof target !== "string" || !HOST_RE.test(target)) err(`MX "${JSON.stringify(m)}" needs a hostname target`);
    else if (!Number.isInteger(priority) || priority < 0 || priority > 65535) err(`MX priority for "${target}" must be 0-65535`);
    else out.MX.push({ target: target.toLowerCase().replace(/\.$/, ""), priority });
  }
  if (r.URL !== undefined) {
    let u = null;
    try { u = new URL(r.URL); } catch {}
    if (!u || !["http:", "https:"].includes(u.protocol) || typeof r.URL !== "string" || r.URL.length > 500) err("URL must be a full http(s) link");
    else if (u.hostname === `${label}.${DOMAIN}`) err("URL can't redirect to itself");
    else out.URL = u.href;
  }
  for (const t of ["A", "AAAA", "TXT", "MX"]) if (asArray(r[t]).length > LIMITS.maxRecordsPerType) err(`too many ${t} records (max ${LIMITS.maxRecordsPerType})`);
  for (const t of ["A", "AAAA", "TXT"]) if (new Set(out[t]).size !== out[t].length) err(`duplicate ${t} values`);
  if (new Set(out.MX.map((m) => m.target)).size !== out.MX.length) err("duplicate MX targets");

  // combos
  const has = (t) => (Array.isArray(out[t]) ? out[t].length > 0 : out[t] !== null);
  if (has("CNAME") && ["A", "AAAA", "TXT", "MX", "URL"].some(has)) err("CNAME can't be mixed with other records (DNS rule). Use A/AAAA instead if you need TXT or MX.");
  if (has("URL") && ["A", "AAAA", "CNAME"].some(has)) err("URL redirect can't be mixed with A, AAAA or CNAME");
  out.proxied = data.proxied === true;
  if (out.proxied && !["A", "AAAA", "CNAME"].some(has)) err('"proxied" only works with A, AAAA or CNAME records');

  return { errors, normalized: { label, owner: o && o.github ? o.github.toLowerCase() : null, records: out } };
}

/** Load every file in a domains dir. Returns { domains: Map(label -> normalized), errors } */
function loadAll(dir = DOMAINS_DIR) {
  const errors = [];
  const domains = new Map();
  const seen = new Map();
  for (const f of fs.readdirSync(dir).sort()) {
    if (f === ".gitkeep") continue;
    if (!f.endsWith(".json")) { errors.push(`${f}: only .json files go in domains/`); continue; }
    const label = f.slice(0, -5);
    const lower = label.toLowerCase();
    if (seen.has(lower)) { errors.push(`${f}: duplicate of ${seen.get(lower)}`); continue; }
    seen.set(lower, f);
    let data;
    try { data = readJson(path.join(dir, f)); } catch (e) { errors.push(`${f}: invalid JSON (${e.message})`); continue; }
    const res = validateDomain(label, data);
    errors.push(...res.errors);
    if (!res.errors.length) domains.set(label, res.normalized);
  }
  // nested names need the parent, owned by the same person
  for (const [label, d] of domains) {
    if (!label.includes(".")) continue;
    const parent = domains.get(label.split(".").slice(1).join("."));
    if (!parent) errors.push(`${label}.json: register "${label.split(".")[1]}" first, then you can add names under it`);
    else if (parent.owner !== d.owner) errors.push(`${label}.json: only the owner of "${parent.label}" can add names under it`);
  }
  // per-user limit (maintainers exempt)
  const counts = new Map();
  for (const d of domains.values()) if (!d.label.includes(".")) counts.set(d.owner, (counts.get(d.owner) || 0) + 1);
  for (const [u, n] of counts) if (n > LIMITS.maxDomainsPerUser && !MAINTAINERS.has(u)) errors.push(`${u} owns ${n} names (max ${LIMITS.maxDomainsPerUser})`);
  const redirects = [...domains.values()].filter((d) => d.records.URL).length;
  if (redirects > LIMITS.maxUrlRedirects) errors.push(`${redirects} URL redirects in total, the zone allows ${LIMITS.maxUrlRedirects}. Use a CNAME or A record instead.`);
  return { domains, errors };
}

module.exports = { ROOT, DOMAIN, DOMAINS_DIR, RESERVED, LIMITS, MAINTAINERS, validateDomain, loadAll, readJson, isPublicIPv4, isPublicIPv6 };
