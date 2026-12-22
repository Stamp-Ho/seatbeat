import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { io } from "next/cache";

function getSupabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !publishableKey) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY must be configured",
    );
  }

  return { url, publishableKey };
}

export async function createClient() {
  const { url, publishableKey } = getSupabaseConfig();
  // Auth reads the clock internally. cookies() alone may resolve during runtime
  // prefetching, so explicitly defer SDK/session work until request time.
  await io();
  const cookieStore = await cookies();

  return createServerClient(url, publishableKey, {
    db: { schema: "global" },
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Server Components cannot write cookies; the proxy refreshes sessions.
        }
      },
    },
  });
}
