// node --test ~/.config/herdr-app/mods/status-jc/adopted.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseAdopted, adoptedToRead, settleAdopted } from "./adopted.js";

test("parseAdopted: missing or invalid file is an empty list", () => {
  assert.deepEqual(parseAdopted(null), []);
  assert.deepEqual(parseAdopted("{"), []);
  assert.deepEqual(parseAdopted('{"a": 1}'), []);
  assert.deepEqual(parseAdopted('["a/b#1", 2]'), ["a/b#1"]);
});

test("adoptedToRead skips found PRs, other owners and malformed keys", () => {
  assert.deepEqual(adoptedToRead(["o/r#5", "x/r#6", "o/r#7", "bad"], ["o/r#7"], ["o"]), [{ key: "o/r#5", repo: "o/r", number: 5 }]);
});

test("adoptedToRead compares owners without case, as gh does", () => {
  assert.deepEqual(adoptedToRead(["SoftwareVidal/r#5"], [], ["softwarevidal"]), [{ key: "SoftwareVidal/r#5", repo: "SoftwareVidal/r", number: 5 }]);
});

test("settleAdopted drops merged or closed PRs, keeps a failed read in the round and the file", () => {
  const read = [
    { key: "o/r#1", repo: "o/r", number: 1, pr: { state: "OPEN", updatedAt: "u1" } },
    { key: "o/r#2", repo: "o/r", number: 2, pr: { state: "MERGED", updatedAt: "u2" } },
    { key: "o/r#3", repo: "o/r", number: 3, pr: null },
  ];
  assert.deepEqual(settleAdopted(["o/r#1", "o/r#2", "o/r#3", "x/y#9"], read), {
    keep: ["o/r#1", "o/r#3", "x/y#9"],
    found: [{ number: 1, repository: { nameWithOwner: "o/r" }, updatedAt: "u1" }, { number: 3, repository: { nameWithOwner: "o/r" }, updatedAt: null }],
  });
});
