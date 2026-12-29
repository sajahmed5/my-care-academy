import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Someone moved to another company in their group while signed in (GROUPS.md).
 * A fresh session names the new one, so they carry on without signing in
 * again. If it can't be refreshed they sign in afresh, which does the same.
 */
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.refreshSession();
  let ok = !error && !!data.session;
  if (ok) {
    const [{ data: claims }, { data: me }] = await Promise.all([
      supabase.auth.getClaims(data.session!.access_token),
      supabase.from("users").select("organisation_id").eq("id", data.session!.user.id).maybeSingle(),
    ]);
    // Still the old company would send them straight back here, round and round.
    ok = !!me && claims?.claims?.["organisation_id"] === me.organisation_id;
  }
  if (!ok) await supabase.auth.signOut({ scope: "local" });

  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const proto = request.headers.get("x-forwarded-proto") ?? new URL(request.url).protocol.replace(/:$/, "");
  return NextResponse.redirect(new URL(ok ? "/dashboard" : "/login", host ? `${proto}://${host}` : request.url));
}
