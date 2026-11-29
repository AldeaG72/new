import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { QUEUED_EVENT_SLUGS } from "@/lib/queue/config";
import { demoCycle } from "@/lib/queue/cycle";
import { queueCookie, verifyQueueToken } from "@/lib/queue/token";
import { supabaseAnonKey, supabaseConfigured, supabaseUrl } from "@/lib/supabase/env";

// 1) Queue gate (spec rule 4): while a queued launch is open, checkout without a valid
//    access token sends the fan back to the queue. 2) Refreshes the Supabase session cookie.
export async function middleware(request: NextRequest) {
  const checkout = request.nextUrl.pathname.match(/^\/e\/([^/]+)\/checkout\/?$/);
  if (checkout && QUEUED_EVENT_SLUGS.has(checkout[1]) && demoCycle().saleOpen) {
    const claims = await verifyQueueToken(request.cookies.get(queueCookie(checkout[1]))?.value);
    if (!claims || claims.slug !== checkout[1]) {
      const url = request.nextUrl.clone();
      url.pathname = `/e/${checkout[1]}/queue`;
      return NextResponse.redirect(url);
    }
  }

  let response = NextResponse.next({ request });
  if (!supabaseConfigured) return response;

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  await supabase.auth.getUser();
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|covers/|api/cron|api/admin|api/stripe|.*\\.(?:svg|png|jpg|jpeg|webp|ico)$).*)"],
};
