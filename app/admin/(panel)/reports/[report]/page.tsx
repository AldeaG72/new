import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { AdminPage, Stat } from "@/components/admin/ui";
import { LiveRefresh } from "@/components/admin/live-refresh";
import { ReportTable } from "@/components/admin/report-table";
import { requireAdmin } from "@/lib/admin/server";
import { loadReport } from "@/lib/reports/load";
import { isReportId } from "@/lib/reports/shared";

export const dynamic = "force-dynamic";

export default async function ReportPage({ params }: { params: Promise<{ report: string }> }) {
  await requireAdmin();
  const { report } = await params;
  if (!isReportId(report)) notFound();
  const [data, locale, t] = await Promise.all([loadReport(report, await getLocale()), getLocale(), getTranslations("reports.ui")]);
  return (
    <AdminPage title={data.title} subtitle={data.description} actions={<LiveRefresh generatedAt={data.generatedAt} />}>
      <p className="-mt-3 mb-5 text-sm">
        <Link href="/admin/reports" className="font-semibold text-accent hover:underline">
          ← {t("back")}
        </Link>
      </p>
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        {data.summary.map((s) => (
          <Stat key={s.label} label={s.label} value={s.value} accent={s.accent} />
        ))}
      </div>
      <ReportTable
        key={`${report}-${locale}`}
        reportId={report}
        columns={data.columns}
        rows={data.rows}
        eventKey={data.eventKey}
        periodKey={data.periodKey}
        chart={data.chart}
        initialFilters={data.initialFilters}
      />
    </AdminPage>
  );
}
