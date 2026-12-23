import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Exercise the real Server Action with Auth/DB boundaries replaced locally.
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    const mocks = {
      "@/utils/supabase/server": "export const createClient = async () => globalThis.__nameLogin.client;",
      "@/utils/supabase/admin": "export const createAdminClient = () => globalThis.__nameLogin.admin;",
      "next/cache": "export const revalidatePath = () => { globalThis.__nameLogin.revalidated = true; };",
    };
    if (context.parentURL?.endsWith("/app/(auth)/actions.ts") && mocks[specifier]) {
      return { url: `data:text/javascript,${encodeURIComponent(mocks[specifier])}`, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});
const { loginWithName } = await import("../app/(auth)/actions.ts");
hooks.deregister();

function fixture({ account = { email: "original@seatbeat.local", auth_user_id: "auth-1" }, userId = "auth-1", signInError = null, status = "ACTIVE" } = {}) {
  const state = { signedIn: null, signedOut: false, revalidated: false, lookedUp: null };
  state.admin = { from: () => ({ select: () => ({ eq: (_, name) => {
    state.lookedUp = name;
    return { maybeSingle: async () => ({ data: account, error: null }) };
  } }) }) };
  state.client = {
    auth: {
      signInWithPassword: async (credentials) => {
        state.signedIn = credentials;
        return { error: signInError };
      },
      getUser: async () => ({ data: { user: { id: userId } }, error: null }),
      signOut: async () => { state.signedOut = true; return { error: null }; },
    },
    rpc: async () => ({ data: [{ status }], error: null }),
  };
  globalThis.__nameLogin = state;
  const form = new FormData();
  form.set("ssafy12banName", "  변경한 이름  ");
  form.set("password", "test-password");
  return { state, form };
}

test("renamed profile signs in with its stored Auth email", async () => {
  const { state, form } = fixture();
  assert.deepEqual(await loginWithName(form), { success: true });
  assert.equal(state.lookedUp, "변경한 이름");
  assert.deepEqual(state.signedIn, { email: "original@seatbeat.local", password: "test-password" });
  assert.equal(state.revalidated, true);
});

test("unknown name and wrong password return the same public error", async () => {
  const unknown = fixture({ account: null });
  const unknownResult = await loginWithName(unknown.form);
  assert.equal(unknown.state.signedIn, null);
  const wrongPassword = fixture({ signInError: { code: "invalid_credentials" } });
  assert.deepEqual(await loginWithName(wrongPassword.form), unknownResult);
  assert.equal(wrongPassword.state.revalidated, false);
});

test("stored email must authenticate the linked Auth user", async () => {
  const { state, form } = fixture({ userId: "different-auth-user" });
  assert.ok((await loginWithName(form)).error);
  assert.equal(state.signedOut, true);
  assert.equal(state.revalidated, false);
});

test("inactive profiles are signed out after password verification", async () => {
  const { state, form } = fixture({ status: "INACTIVE" });
  assert.ok((await loginWithName(form)).error);
  assert.equal(state.signedOut, true);
  assert.equal(state.revalidated, false);
});
