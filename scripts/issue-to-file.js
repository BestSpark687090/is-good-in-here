#!/usr/bin/env node
"use strict";
/* Turn an issue-form body into domains/<name>.json, validate it, write issue-result.md and step outputs. */
const fs = require("fs");
const path = require("path");
const { validateDomain, loadAll, DOMAINS_DIR, DOMAIN } = require("./lib");

const body = String(process.env.ISSUE_BODY || "");
const author = String(process.env.ISSUE_AUTHOR || "");
const field = (name) => {
  const m = body.match(new RegExp(`### ${name}\\s*\\n+([\\s\\S]*?)(?=\\n### |$)`));
  const v = m ? m[1].trim() : "";
  return v === "_No response_" ? "" : v;
};
const label = field("Subdomain").toLowerCase().replace(/\.is-good-in\.here$/, "").trim();
const type = field("Record type").trim();
const value = field("Value").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
const proxied = /- \[x\] Put it behind/i.test(body);
const email = field("Email \\(optional, public\\)");
const description = field("What's it for\\? \\(optional\\)");

const data = { owner: { github: author }, records: {} };
if (email) data.owner.email = email;
if (description) data.description = description.slice(0, 200);
if (type === "CNAME" || type === "URL") data.records[type] = value[0] || "";
else if (type === "A" || type === "AAAA") data.records[type] = value;
if (proxied) data.proxied = true;

const errors = [];
if (!/^[a-z0-9.-]+$/.test(label)) errors.push("The subdomain can only use a-z, 0-9, dots and dashes.");
if (!["CNAME", "A", "AAAA", "URL"].includes(type)) errors.push("Pick a record type.");
if (!errors.length) {
  if (fs.existsSync(path.join(DOMAINS_DIR, `${label}.json`))) errors.push(`\`${label}\` is already taken.`);
  errors.push(...validateDomain(label, data).errors);
}
if (!errors.length) {
  fs.writeFileSync(path.join(DOMAINS_DIR, `${label}.json`), JSON.stringify(data, null, 2) + "\n");
  errors.push(...loadAll().errors.filter((e) => e.startsWith(`${label}.json`) || e.includes(author.toLowerCase())));
}
const ok = errors.length === 0;
const md = ok
  ? `Looks good! Here's the file it'll make:\n\n\`\`\`json\n${JSON.stringify(data, null, 2)}\n\`\`\`\n\nA maintainer will check it and add the \`approved\` label, then a PR opens on its own. After that's merged, a maintainer adds the DNS record in Cloudflare. It can take a bit for **${label}.${DOMAIN}** to go live.`
  : `Couldn't use this yet:\n\n${errors.map((e) => `- ${e}`).join("\n")}\n\nEdit the issue to fix it and I'll check again.`;
fs.writeFileSync("issue-result.md", md);
if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `ok=${ok}\nlabel=${ok ? label : ""}\n`);
console.log(ok ? `ok: ${label}` : `not ok:\n${errors.join("\n")}`);
