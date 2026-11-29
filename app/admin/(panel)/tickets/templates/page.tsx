import { getTranslations } from "next-intl/server";
import { setDefaultTemplate } from "@/lib/admin/actions";
import { AdminPage, btn } from "@/components/admin/ui";
import { TicketPreview } from "@/components/admin/ticket-preview";
import { requireAdmin } from "@/lib/admin/server";

export const dynamic = "force-dynamic";

// Ticket templates: how a ticket looks when printed / saved as PDF (browser print).
export default async function AdminTemplates() {
  const { db } = await requireAdmin();
  const [t, tp] = await Promise.all([getTranslations("admin"), getTranslations("adminPages")]);
  const { data: templates } = await db.from("ticket_templates").select("*").order("created_at");
  return (
    <AdminPage title={t("items.templates")} subtitle={tp("templates")}>
      <div className="grid gap-6 xl:grid-cols-3">
        {(templates ?? []).map((tpl) => (
          <section key={tpl.id} className="rounded-card border border-line bg-surface p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold">{tpl.name}</h2>
              {tpl.is_default ? (
                <span className="rounded-full bg-accent/15 px-2.5 py-1 text-xs font-semibold text-accent">{tp("default")}</span>
              ) : (
                <form action={setDefaultTemplate}>
                  <input type="hidden" name="templateId" value={tpl.id} />
                  <button type="submit" className={btn}>{tp("makeDefault")}</button>
                </form>
              )}
            </div>
            <TicketPreview layout={tpl.layout} accent={tpl.accent} footer={tpl.footer_text} />
            <a href={`/admin/tickets/templates/${tpl.id}/print`} target="_blank" className={`${btn} mt-3`}>
              {tp("printPdf")}
            </a>
          </section>
        ))}
      </div>
    </AdminPage>
  );
}
