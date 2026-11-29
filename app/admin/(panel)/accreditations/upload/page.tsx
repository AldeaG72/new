import { getTranslations } from "next-intl/server";
import { importAccreditations } from "@/lib/admin/actions";
import { AdminPage, input } from "@/components/admin/ui";
import { CsvPicker } from "@/components/admin/csv-picker";
import { requireAdmin } from "@/lib/admin/server";
import { withSql } from "@/lib/admin/sql";

export const dynamic = "force-dynamic";

const SAMPLE = `name,company,email
Ana Ionescu,Radio Nord FM,ana@example.test
Mihai Pop,Fotografia Urbană,mihai@example.test
Ioana Rusu,,ioana@example.test
X,,bad-email`;

// Upload import: a CSV (name, company, email) becomes accreditations in one group; bad rows are reported.
export default async function AdminAccUpload() {
  await requireAdmin();
  const [t, tp] = await Promise.all([getTranslations("admin"), getTranslations("adminPages")]);
  const groups = await withSql((sql) => sql<{ id: string; name: string; title: string; quota: number }[]>`
    select g.id, g.name, e.title, g.quota from public.accreditation_groups g join public.events e on e.id = g.event_id order by e.title, g.name`);
  return (
    <AdminPage title={t("items.accUpload")} subtitle={tp("accUpload")}>
      <form action={importAccreditations} className="max-w-3xl space-y-4 rounded-card border border-line bg-surface p-5">
        <label className="block text-sm">
          <span className="text-muted">{t("col.group")}</span>
          <select name="groupId" required className={`${input} mt-1 w-full`}>
            {groups.map((g) => <option key={g.id} value={g.id}>{g.title} · {g.name} ({g.quota})</option>)}
          </select>
        </label>
        <CsvPicker sample={SAMPLE} label={tp("csvLabel")} chooseLabel={tp("chooseFile")} />
        <button type="submit" className="min-h-12 rounded-full bg-accent px-6 font-semibold text-accent-fg">{tp("runImport")}</button>
      </form>
    </AdminPage>
  );
}
