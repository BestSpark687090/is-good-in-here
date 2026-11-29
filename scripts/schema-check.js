#!/usr/bin/env node
"use strict";
/* Check every domains/*.json against schema/domain.schema.json (JSON Schema 2020-12). */
const fs = require("fs");
const path = require("path");
const Ajv2020 = require("ajv/dist/2020");
const addFormats = require("ajv-formats");
const { ROOT, DOMAINS_DIR } = require("./lib");

const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);
const check = ajv.compile(JSON.parse(fs.readFileSync(path.join(ROOT, "schema/domain.schema.json"), "utf8")));
let bad = 0;
for (const f of fs.readdirSync(DOMAINS_DIR).filter((f) => f.endsWith(".json")).sort()) {
  let data;
  try { data = JSON.parse(fs.readFileSync(path.join(DOMAINS_DIR, f), "utf8")); } catch (e) { console.error(`${f}: invalid JSON (${e.message})`); bad++; continue; }
  if (!check(data)) { bad++; for (const e of check.errors) console.error(`${f}: ${e.instancePath || "/"} ${e.message}`); }
}
if (bad) { console.error(`✗ ${bad} file(s) don't match the schema`); process.exit(1); }
console.log("✓ schema ok");
