"use client";

import { useOptimistic, useTransition } from "react";
import { motion } from "framer-motion";
import { useTranslations } from "next-intl";
import { Check, Plus } from "lucide-react";
import { toggleFollowArtist } from "@/app/actions/follow";
import { RollingNumber } from "@/components/motion/rolling-number";
import { cn } from "@/lib/utils";

/** Follow an artist: flips at once (optimistic), the follower count rolls to its new value. */
export function FollowButton({ artistId, slug, following, count, signedIn }: { artistId: string; slug: string; following: boolean; count: number; signedIn: boolean }) {
  const t = useTranslations("artist");
  const [, start] = useTransition();
  const [state, setState] = useOptimistic({ following, count });
  return (
    <div className="flex items-center gap-4">
      <form
        action={(fd) =>
          start(async () => {
            if (signedIn) setState((s) => ({ following: !s.following, count: s.count + (s.following ? -1 : 1) }));
            await toggleFollowArtist(fd);
          })
        }
      >
        <input type="hidden" name="artistId" value={artistId} />
        <input type="hidden" name="slug" value={slug} />
        <motion.button
          type="submit"
          whileTap={{ scale: 0.94 }}
          aria-pressed={state.following}
          className={cn(
            "inline-flex min-h-12 items-center gap-2 rounded-full px-6 font-semibold transition-colors",
            state.following ? "border border-accent text-accent hover:bg-accent/10" : "bg-accent text-accent-fg hover:brightness-95",
          )}
        >
          <motion.span key={String(state.following)} initial={{ scale: 0.4, rotate: -45 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 600, damping: 20 }}>
            {state.following ? <Check className="size-5" aria-hidden /> : <Plus className="size-5" aria-hidden />}
          </motion.span>
          {state.following ? t("following") : t("follow")}
        </motion.button>
      </form>
      <p className="text-sm text-muted">
        <span className="font-poster text-2xl font-black text-fg">
          <RollingNumber value={state.count} />
        </span>{" "}
        {t("followers", { count: state.count })}
      </p>
    </div>
  );
}
