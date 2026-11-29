"use client";

import { useState } from "react";

/** CSV text area with an optional file picker (the file is read in the browser). */
export function CsvPicker({ sample, label, chooseLabel }: { sample: string; label: string; chooseLabel: string }) {
  const [text, setText] = useState(sample);
  const [name, setName] = useState("pasted.csv");
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm text-muted">{label}</span>
        <label className="inline-flex min-h-9 cursor-pointer items-center rounded-full border border-line px-3 text-xs font-semibold hover:border-accent">
          {chooseLabel}
          <input
            type="file"
            accept=".csv,text/csv,text/plain"
            className="sr-only"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              setName(f.name);
              setText(await f.text());
            }}
          />
        </label>
      </div>
      <input type="hidden" name="fileName" value={name} />
      <textarea name="csv" value={text} onChange={(e) => setText(e.target.value)} rows={10} className="w-full rounded-xl border border-line bg-bg p-3 font-mono text-sm" />
    </div>
  );
}
