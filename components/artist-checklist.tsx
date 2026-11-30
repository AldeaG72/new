"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Avatar } from "@/components/avatars";

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Pick the artists playing at an event: a searchable checklist (form field "artists"). */
export function ArtistChecklist({ artists, selected, labels }: { artists: { id: string; name: string; image: string | null; genres: string[] }[]; selected: string[]; labels: { search: string; chosen: string; none: string } }) {
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState(new Set(selected));
  const shown = useMemo(() => {
    const w = fold(q).split(/\s+/).filter(Boolean);
    return artists.filter((a) => w.every((x) => fold(`${a.name} ${a.genres.join(" ")}`).includes(x)));
  }, [artists, q]);
  return (
    <div className="rounded-xl border border-line bg-bg p-3">
      <label className="relative block">
        <span className="sr-only">{labels.search}</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={labels.search} className="min-h-11 w-full rounded-xl border border-line bg-surface pl-9 pr-3 text-sm" />
      </label>
      <p className="mt-2 px-1 text-xs text-muted">{labels.chosen.replace("{count}", String(picked.size))}</p>
      <ul className="mt-1 grid max-h-72 gap-1 overflow-y-auto sm:grid-cols-2">
        {shown.map((a) => (
          <li key={a.id}>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-2 hover:bg-surface has-[:checked]:bg-accent/10">
              <input
                type="checkbox"
                name="artists"
                value={a.id}
                checked={picked.has(a.id)}
                onChange={(e) => setPicked((s) => { const n = new Set(s); if (e.target.checked) n.add(a.id); else n.delete(a.id); return n; })}
                className="size-5 accent-[var(--color-accent)]"
              />
              <Avatar name={a.name} src={a.image} size={28} />
              <span className="min-w-0 truncate text-sm font-medium">{a.name}</span>
            </label>
          </li>
        ))}
        {shown.length === 0 && <li className="px-2 py-4 text-sm text-muted">{labels.none}</li>}
      </ul>
      {/* Unchecked artists that are filtered out of view still count as selected */}
      {[...picked].filter((id) => !shown.some((a) => a.id === id)).map((id) => (
        <input key={id} type="hidden" name="artists" value={id} />
      ))}
    </div>
  );
}
