import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import Image from "next/image";
import { getLocale, getTranslations } from "next-intl/server";
import { AdminPage, Tag } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/server";
import { withSql } from "@/lib/admin/sql";
import { formatNumber } from "@/lib/format";

export const dynamic = "force-dynamic";

// Media gallery: every cover image shipped with the app, where it is used and its license source.
export default async function AdminContent() {
  await requireAdmin();
  const [t, tp, locale] = await Promise.all([getTranslations("admin"), getTranslations("adminPages"), getLocale()]);
  const dir = path.join(process.cwd(), "public", "covers");
  const files = (await readdir(dir).catch(() => [] as string[])).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).sort();
  const sources = await readFile(path.join(dir, "SOURCES.md"), "utf8").catch(() => "");
  const imageId = (f: string) => sources.match(new RegExp(`${f.replace(".", "\\.")}.*?image id (\\S+?)\\)`))?.[1] ?? null;
  const sizes = await Promise.all(files.map((f) => stat(path.join(dir, f)).then((s) => s.size).catch(() => 0)));
  const usage = await withSql((sql) => sql<{ url: string; n: number }[]>`select cover_image_url url, count(*)::int n from public.events where cover_image_url is not null group by 1`);
  const used = new Map(usage.map((u) => [u.url.split("/").pop() ?? "", u.n]));
  const totalKb = Math.round(sizes.reduce((s, x) => s + x, 0) / 1024);

  return (
    <AdminPage title={t("items.mediaGallery")} subtitle={tp("mediaIntro", { count: files.length, size: formatNumber(totalKb, locale) })}>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {files.map((f, i) => {
          const id = imageId(f);
          return (
            <figure key={f} className="overflow-hidden rounded-card border border-line bg-surface">
              <div className="relative aspect-video">
                <Image src={`/covers/${f}`} alt="" fill sizes="(min-width: 1024px) 25vw, 50vw" className="object-cover" />
              </div>
              <figcaption className="space-y-1 p-3 text-xs">
                <p className="font-mono font-semibold text-fg">{f}</p>
                <p className="flex flex-wrap gap-1 text-muted">
                  <Tag>{formatNumber(Math.round(sizes[i] / 1024), locale)} KB</Tag>
                  <Tag>{tp("usedIn", { count: used.get(f) ?? 0 })}</Tag>
                </p>
                {id && (
                  <a href={`https://images.unsplash.com/${id}`} target="_blank" rel="noreferrer" className="block truncate text-accent hover:underline">
                    Unsplash · {id}
                  </a>
                )}
              </figcaption>
            </figure>
          );
        })}
      </div>
      <p className="mt-6 text-xs text-muted">{tp("license")}</p>
    </AdminPage>
  );
}
