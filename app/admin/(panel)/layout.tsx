import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ExternalLink, LogOut } from "lucide-react";
import { signOut } from "@/app/actions/auth";
import { AdminShell } from "@/components/admin/admin-shell";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { redis } from "@/lib/redis";
import { getViewer } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Admin · biletzel" };

// Platform admin area: only role 'admin'. Organizers keep their own, RLS-limited panel.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "admin") redirect("/admin/login");
  if (redis) void redis.set(`online:${viewer.id}`, Date.now(), { ex: 300 }).catch(() => null);
  const t = await getTranslations("auth");
  return (
    <AdminShell>
      <div className="flex items-center justify-end gap-2 border-b border-line px-5 py-3 print:hidden sm:px-8">
        <Link href="/" className="mr-auto inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg">
          biletzel <ExternalLink className="size-3.5" aria-hidden />
        </Link>
        <LocaleSwitcher />
        <span className="hidden text-sm text-muted sm:inline">{viewer.displayName}</span>
        <form action={signOut}>
          <button type="submit" aria-label={t("signOut")} title={t("signOut")} className="grid size-10 place-items-center rounded-full text-muted hover:bg-surface hover:text-fg">
            <LogOut className="size-5" aria-hidden />
          </button>
        </form>
      </div>
      {children}
    </AdminShell>
  );
}
