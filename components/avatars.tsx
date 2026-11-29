import { cn } from "@/lib/utils";

// Generated avatars (gradient + initials) — no real photos of people anywhere in the prototype.
const GRADIENTS = [
  "from-[#a6e51f] to-[#3dd6ff]",
  "from-[#ff7a59] to-[#ffcf3d]",
  "from-[#a78bfa] to-[#f472b6]",
  "from-[#34d399] to-[#3b82f6]",
  "from-[#f59e0b] to-[#ef4444]",
  "from-[#22d3ee] to-[#a3e635]",
];

function hash(s: string) {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0;
  return Math.abs(h);
}

export function initialsOf(name: string) {
  return name
    .replace(/\(.*?\)/g, "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

export function Avatar({ name, size = 32, className, src }: { name: string; size?: number; className?: string; src?: string | null }) {
  if (src)
    return (
      // eslint-disable-next-line @next/next/no-img-element -- admin-provided URL on any host
      <img src={src} alt="" width={size} height={size} style={{ width: size, height: size }} className={cn("shrink-0 rounded-full object-cover ring-2 ring-bg", className)} />
    );
  return (
    <span
      aria-hidden
      style={{ width: size, height: size, fontSize: size * 0.38 }}
      className={cn(
        "grid shrink-0 place-items-center rounded-full bg-gradient-to-br font-bold text-[#0a0a0b] ring-2 ring-bg",
        GRADIENTS[hash(name) % GRADIENTS.length],
        className,
      )}
    >
      {initialsOf(name)}
    </span>
  );
}

export function AvatarStack({ names, max = 3, size = 28, label }: { names: string[]; max?: number; size?: number; label?: string }) {
  return (
    // `relative` keeps the screen-reader text (absolutely positioned) inside the card; without
    // it the text anchors to the page and stretches it sideways past the card rows.
    <span className="relative flex -space-x-2">
      {/* The faces are decoration; this is what screen readers hear */}
      {label && <span className="sr-only">{label}</span>}
      {names.slice(0, max).map((n) => (
        <Avatar key={n} name={n} size={size} />
      ))}
    </span>
  );
}
