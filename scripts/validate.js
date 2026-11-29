#!/usr/bin/env node
"use strict";
/* Validate every file in domains/. With --pr also check that the PR author only touches files they own.
   PR mode env: PR_AUTHOR (github login), BASE_SHA (commit the PR is based on; defaults to origin/main). */
const { execFileSync } = require("child_process");
const { loadAll, validateDomain, MAINTAINERS } = require("./lib");

const errors = [];
const { domains, errors: loadErrors } = loadAll();
errors.push(...loadErrors);

if (process.argv.includes("--pr")) {
  const author = String(process.env.PR_AUTHOR || "").toLowerCase();
  const base = process.env.BASE_SHA || "origin/main";
  if (!author) errors.push("PR_AUTHOR isn't set");
  const isMaintainer = MAINTAINERS.has(author);
  const git = (...a) => execFileSync("git", a, { encoding: "utf8" });
  const oldOwner = (file) => {
    try {
      const d = JSON.parse(git("show", `${base}:${file}`));
      return d && d.owner && typeof d.owner.github === "string" ? d.owner.github.toLowerCase() : null;
    } catch { return null; }
  };
  const lines = git("diff", "--name-status", "-M", `${base}...HEAD`).trim().split("\n").filter(Boolean);
  for (const line of lines) {
    const [status, a, b] = line.split("\t");
    const touched = status.startsWith("R") ? [["D", a], ["A", b]] : [[status[0], a]];
    for (const [s, file] of touched) {
      const m = /^domains\/([^/]+)\.json$/.exec(file);
      if (!m) { if (!isMaintainer) errors.push(`${file}: you can only change files in domains/ (ask a maintainer for anything else)`); continue; }
      if (isMaintainer) continue;
      const label = m[1];
      const now = domains.get(label);
      if (s === "A") {
        if (now && now.owner !== author) errors.push(`${file}: "owner.github" has to be you (${author}), not ${now.owner}`);
      } else if (s === "M") {
        const was = oldOwner(file);
        if (was && was !== author) errors.push(`${file}: belongs to ${was}, you can only edit your own files`);
        if (now && now.owner !== author) errors.push(`${file}: you can't hand a name to someone else in a PR (owner must stay ${author})`);
      } else if (s === "D") {
        const was = oldOwner(file);
        if (was && was !== author) errors.push(`${file}: belongs to ${was}, you can only delete your own files`);
      }
    }
  }
  if (!lines.length) errors.push("this PR doesn't change anything");
}

if (errors.length) {
  console.error(`✗ ${errors.length} problem(s):`);
  for (const e of errors) console.error(`  - ${e}`);
  if (process.env.GITHUB_STEP_SUMMARY) require("fs").appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### ✗ Validation failed\n\n${errors.map((e) => `- ${e}`).join("\n")}\n`);
  process.exit(1);
}
console.log(`✓ ${domains.size} domain file(s) look good`);
if (process.env.GITHUB_STEP_SUMMARY) require("fs").appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### ✓ All good\n\n${domains.size} domain file(s) passed.\n`);
module.exports = { validateDomain };
