import { getLocale, getTranslations } from "next-intl/server";
import { AdminPage, Stat } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/server";
import { withSql } from "@/lib/admin/sql";
import { formatNumber } from "@/lib/format";

export const dynamic = "force-dynamic";

// Customer groups (rule-based segments used for targeting and support).
export default async function AdminCustomerGroups() {
  await requireAdmin();
  const [t, tp, locale] = await Promise.all([getTranslations("admin"), getTranslations("adminPages"), getLocale()]);
  const [g] = await withSql((sql) => sql`
    select
      (select count(*)::int from public.profiles where role = 'fan') fans,
      (select count(*)::int from public.profiles where role = 'organizer') organizers,
      (select count(*)::int from public.profiles where role = 'admin') admins,
      (select count(distinct user_id)::int from public.orders where status = 'paid') buyers,
      (select count(*)::int from (select user_id from public.orders where status = 'paid' group by user_id having count(*) > 1) x) repeat_buyers,
      (select count(distinct user_id)::int from public.waitlist_entries where status in ('waiting','offered')) waitlisted,
      (select count(distinct user_id)::int from public.follows) followers,
      (select count(*)::int from public.profiles p join auth.users u on u.id = p.id where u.email like '%@visitors.pulse.test') visitors,
      (select count(*)::int from public.profiles where not share_attendance) private_profiles`);
  const groups = ["fans", "organizers", "admins", "buyers", "repeat_buyers", "waitlisted", "followers", "visitors", "private_profiles"] as const;
  return (
    <AdminPage title={t("items.customerGroups")} subtitle={tp("groupsIntro")}>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {groups.map((k) => (
          <Stat key={k} label={tp(`group.${k}`)} value={formatNumber(Number(g[k]), locale)} hint={tp(`groupHint.${k}`)} />
        ))}
      </div>
    </AdminPage>
  );
}
