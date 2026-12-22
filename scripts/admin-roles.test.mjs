import test from "node:test";
import assert from "node:assert/strict";
import { canManageRole, canViewGuide } from "../utils/roles.ts";

test("administrators manage only strictly lower roles", () => {
  assert.equal(canManageRole("super_admin", "teacher"), true);
  assert.equal(canManageRole("teacher", "teacher"), false);
  assert.equal(canManageRole("teacher", "super_admin"), false);
  assert.equal(canManageRole("super_admin", "super_admin"), false);
  assert.equal(canManageRole("teacher", "class_admin"), true);
  assert.equal(canManageRole("teacher", "song_admin"), true);
  assert.equal(canManageRole("class_admin", "song_admin"), false);
  assert.equal(canManageRole("song_admin", "class_admin"), false);
  assert.equal(canManageRole("class_admin", "user"), true);
  assert.equal(canManageRole("song_admin", "user"), true);
  assert.equal(canManageRole("user", "user"), false);
  assert.equal(canManageRole("teacher", "invalid"), false);
});

test("super admins, teachers and class leaders can access the operating guide", () => {
  assert.equal(canViewGuide("super_admin"), true);
  assert.equal(canViewGuide("teacher"), true);
  assert.equal(canViewGuide("class_admin"), true);
  for (const role of ["song_admin", "user"]) assert.equal(canViewGuide(role), false);
});
