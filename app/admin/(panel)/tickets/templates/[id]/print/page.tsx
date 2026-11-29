import { notFound } from "next/navigation";
import { PrintButton } from "@/components/admin/print-button";
import { TicketPreview } from "@/components/admin/ticket-preview";
import { requireAdmin } from "@/lib/admin/server";

// Printable ticket (browser "Save as PDF").
export default async function PrintTemplate({ params }: { params: Promise<{ id: string }> }) {
  const { db } = await requireAdmin();
  const { id } = await params;
  const { data: tpl } = await db.from("ticket_templates").select("*").eq("id", id).single();
  if (!tpl) notFound();
  return (
    <div className="p-8 print:p-0">
      <PrintButton />
      <TicketPreview layout={tpl.layout} accent={tpl.accent} footer={tpl.footer_text} print />
    </div>
  );
}
