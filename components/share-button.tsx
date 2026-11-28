"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Share2 } from "lucide-react";

export function ShareButton({ title }: { title: string }) {
  const t = useTranslations("event");
  const [copied, setCopied] = useState(false);

  async function share() {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch {
        /* cancelled → fall back to copy */
      }
    }
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <button
      type="button"
      onClick={share}
      className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line px-4 text-sm font-medium hover:bg-surface"
    >
      {copied ? <Check className="size-4 text-accent" aria-hidden /> : <Share2 className="size-4" aria-hidden />}
      {copied ? t("copied") : t("share")}
    </button>
  );
}
