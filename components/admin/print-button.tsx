"use client";

export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className="mb-6 min-h-11 rounded-full bg-accent px-5 font-semibold text-accent-fg print:hidden">
      Print / PDF
    </button>
  );
}
