"use strict";
/* Quick checks for the validator. Run: npm test */
const assert = require("assert");
const { validateDomain } = require("../scripts/lib");
const ok = (label, d) => { const r = validateDomain(label, d); assert.deepStrictEqual(r.errors, [], `${label} should pass: ${r.errors.join("; ")}`); };
const bad = (label, d, re) => { const r = validateDomain(label, d); assert(r.errors.some((e) => re.test(e)), `${label} should fail with ${re}, got: ${r.errors.join("; ") || "no errors"}`); };
const me = { github: "alice" };

ok("alice", { owner: me, records: { CNAME: "alice.github.io" } });
ok("alice", { owner: me, records: { A: ["1.1.1.1", "8.8.8.8"], TXT: "hello", MX: [{ target: "mx.example.com", priority: 5 }] }, proxied: true });
ok("alice", { owner: { github: "alice", email: "a@b.co" }, records: { URL: "https://example.com/me" } });
ok("blog.alice", { owner: me, records: { AAAA: "2606:4700::1111" } });

bad("www", { owner: me, records: { CNAME: "x.github.io" } }, /reserved/);
bad("Alice", { owner: me, records: { CNAME: "x.github.io" } }, /lowercase/);
bad("-x", { owner: me, records: { CNAME: "x.github.io" } }, /valid name/);
bad("alice", { owner: me, records: { CNAME: "x.github.io", TXT: "hi" } }, /mixed/);
bad("alice", { owner: me, records: { URL: "https://x.com", A: "1.1.1.1" } }, /URL redirect/);
bad("alice", { owner: me, records: { A: "192.168.1.1" } }, /public IPv4/);
bad("alice", { owner: me, records: { A: "127.0.0.1" } }, /public IPv4/);
bad("alice", { owner: me, records: { AAAA: "::1" } }, /public IPv6/);
bad("alice", { owner: me, records: { TXT: "hi" }, proxied: true }, /proxied/);
bad("alice", { owner: me, records: {} }, /at least one/);
bad("alice", { owner: me, records: { NS: "ns.example.com" } }, /unknown record type/);
bad("alice", { records: { A: "1.1.1.1" } }, /owner/);
bad("alice", { owner: me, records: { URL: "javascript:alert(1)" } }, /URL must be/);
bad("alice", { owner: me, records: { CNAME: "is-good-in.here" } }, /root domain/);
bad("a.b.c", { owner: me, records: { A: "1.1.1.1" } }, /one level/);
bad("alice", { owner: me, records: { A: ["1.1.1.1", "1.1.1.1"] } }, /duplicate/);
bad("alice", { owner: me, records: { A: "1.1.1.1" }, extra: 1 }, /unknown key/);
console.log("✓ all validator tests passed");
