import Image from "next/image";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { AvatarStack } from "@/components/avatars";
import { badge, fromPrice, type PublicEvent } from "@/lib/events";
import { formatEventDate, formatMoney, saleOpens } from "@/lib/format";
import type { FriendGoing } from "@/lib/viewer-context";
import { cn } from "@/lib/utils";

const BADGE_STYLE = {
  sold_out: "bg-danger text-white",
  last_tickets: "bg-warning text-[#0a0a0b]",
  launch: "bg-accent text-accent-fg",
  past: "bg-surface-2 text-muted",
} as const;

export async function EventCard({
  event,
  friends = [],
  className,
  priority = false,
}: {
  event: PublicEvent;
  friends?: FriendGoing[];
  className?: string;
  priority?: boolean;
}) {
  const [t, locale] = await Promise.all([getTranslations(), getLocale()]);
  const launchLabel = (o: ReturnType<typeof saleOpens>) => ("in" in o ? t("badge.launchIn", { time: o.in }) : t("badge.launchAt", { when: o.at }));
  const b = badge(event);
  const price = fromPrice(event);

  return (
    <Link
      href={`/e/${event.slug}`}
      className={cn("group block w-full overflow-hidden rounded-card border border-line bg-surface transition hover:border-fg/30", className)}
    >
      <div className="relative aspect-[16/10] overflow-hidden bg-surface-2">
        {event.cover_image_url && (
          <Image
            src={event.cover_image_url}
            alt=""
            fill
            priority={priority}
            sizes="(min-width: 1024px) 320px, (min-width: 640px) 45vw, 80vw"
            className="object-cover transition duration-500 group-hover:scale-[1.03]"
          />
        )}
        {b && (
          <span className={cn("absolute left-3 top-3 rounded-full px-2.5 py-1 text-xs font-bold", BADGE_STYLE[b.kind])}>
            {b.kind === "launch" ? launchLabel(saleOpens(b.at, locale, event.venues?.city)) : t(`badge.${b.kind}`)}
          </span>
        )}
      </div>
      {/* Perforation: the card is a ticket, the info below is its stub */}
      <div aria-hidden className="relative h-0">
        <span className="absolute -left-2.5 -top-2.5 size-5 rounded-full border border-line bg-bg" />
        <span className="absolute -right-2.5 -top-2.5 size-5 rounded-full border border-line bg-bg" />
        <span className="absolute inset-x-4 top-0 border-t border-dashed border-fg/20" />
      </div>
      <div className="space-y-1 p-4 pt-3.5">
        <p className="text-xs font-semibold text-accent">{formatEventDate(event.starts_at, locale, event.venues?.city)}</p>
        <h3 className="line-clamp-1 font-poster text-2xl font-black leading-tight">{event.title}</h3>
        <p className="line-clamp-1 text-sm text-muted">
          {event.venues?.name} · {event.venues?.city}
        </p>
        <div className="flex min-h-7 items-center justify-between pt-1">
          <span className="text-sm font-semibold">
            {price !== null && t("feed.from", { price: formatMoney(price, event.currency, locale) })}
          </span>
          {friends.length > 0 && <AvatarStack names={friends.map((f) => f.display_name)} size={24} label={t("feed.friendsGoingCount", { count: friends.length })} />}
        </div>
      </div>
    </Link>
  );
}
