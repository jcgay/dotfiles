// node --test ~/.config/herdr-app/mods/spaces-jc/place.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { placeOf, repoLooks } from "./place.js";

test("placeOf reads folder, repo and branch from one answer", () => {
  assert.deepEqual(placeOf({ code: 0, stdout: "/w/x\n/r/.git\nrefs/heads/feat/x\n" }), { top: "/w/x", repo: "/r/.git", branch: "feat/x" });
  assert.equal(placeOf({ code: 0, stdout: "/w/x\n/r/.git\nHEAD\n" }).branch, "(detached)");
});

test("placeOf gives up on a newline in a folder name and on a branch without a commit", () => {
  assert.equal(placeOf({ code: 0, stdout: "/w/a\nb\n/w/a\nb/.git\nrefs/heads/main\n" }), null);
  assert.equal(placeOf({ code: 128, stdout: "/w\n/w/.git\nHEAD\n" }), null);
});

test("repoLooks looks at once, then waits out the gap without losing the last write", () => {
  const touched = new Set(["r"]), looked = new Map();
  assert.deepEqual(repoLooks(touched, looked, 1000, 5000), ["r"]);
  touched.add("r");
  assert.deepEqual(repoLooks(touched, looked, 3000, 5000), []);
  assert.deepEqual(repoLooks(touched, looked, 6000, 5000), ["r"]);
  assert.deepEqual(repoLooks(touched, looked, 20000, 5000), []);
});
