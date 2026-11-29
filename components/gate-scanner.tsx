"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import jsQR from "jsqr";
import { CheckCircle2, Camera, CameraOff, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";

type Result = { result: string; usedAt?: string; event?: string; type?: string; holder?: string; seq?: number };

/** Organizer gate scanner: camera (jsQR) or pasted code → /api/scan. */
export function GateScanner() {
  const t = useTranslations("scan");
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const lastToken = useRef<string>("");
  const [on, setOn] = useState(false);
  const [code, setCode] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [camError, setCamError] = useState(false);

  async function check(token: string) {
    const res = await fetch("/api/scan", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token }) });
    setResult(await res.json());
  }

  async function start() {
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      video.current!.srcObject = stream.current;
      await video.current!.play();
      setOn(true);
      setCamError(false);
    } catch {
      setCamError(true);
    }
  }
  function stop() {
    stream.current?.getTracks().forEach((tr) => tr.stop());
    stream.current = null;
    setOn(false);
  }

  useEffect(() => {
    if (!on) return;
    let raf = 0;
    const loop = () => {
      const v = video.current;
      const c = canvas.current;
      if (v && c && v.readyState >= 2) {
        c.width = v.videoWidth;
        c.height = v.videoHeight;
        const ctx = c.getContext("2d", { willReadFrequently: true })!;
        ctx.drawImage(v, 0, 0);
        const img = ctx.getImageData(0, 0, c.width, c.height);
        const qr = jsQR(img.data, img.width, img.height);
        if (qr?.data && qr.data !== lastToken.current) {
          lastToken.current = qr.data;
          void check(qr.data);
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [on]);

  useEffect(() => stop, []);

  const ok = result?.result === "ok";
  return (
    <div className="space-y-4">
      <div className="relative aspect-square w-full max-w-sm overflow-hidden rounded-card border border-line bg-surface">
        <video ref={video} playsInline muted className={cn("size-full object-cover", !on && "hidden")} />
        {!on && <div className="grid size-full place-items-center text-muted"><Camera className="size-10" aria-hidden /></div>}
        <canvas ref={canvas} className="hidden" />
      </div>
      <button type="button" onClick={on ? stop : start} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-accent px-6 font-semibold text-accent-fg">
        {on ? <CameraOff className="size-5" aria-hidden /> : <Camera className="size-5" aria-hidden />} {on ? t("stop") : t("start")}
      </button>
      {camError && <p className="text-sm text-warning">{t("noCamera")}</p>}

      <form onSubmit={(e) => { e.preventDefault(); void check(code); }} className="flex max-w-sm gap-2">
        <input value={code} onChange={(e) => setCode(e.target.value)} placeholder={t("paste")} className="min-h-11 flex-1 rounded-xl border border-line bg-bg px-3 text-sm" aria-label={t("paste")} />
        <button type="submit" className="min-h-11 rounded-full border border-line px-4 text-sm font-medium">{t("check")}</button>
      </form>

      {result && (
        <div role="status" className={cn("max-w-sm rounded-card p-5", ok ? "bg-accent text-accent-fg" : "bg-danger text-white")}>
          <p className="flex items-center gap-2 font-display text-xl font-bold">
            {ok ? <CheckCircle2 className="size-7" aria-hidden /> : <XCircle className="size-7" aria-hidden />}
            {t.has(`result.${result.result}`) ? t(`result.${result.result}`, { time: result.usedAt ? new Date(result.usedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "" }) : result.result}
          </p>
          {result.event && <p className="mt-1 text-sm opacity-90">{result.event} · {result.type} #{result.seq} · {result.holder}</p>}
        </div>
      )}
    </div>
  );
}
