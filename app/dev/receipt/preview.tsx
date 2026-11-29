"use client";

import { useState } from "react";
import { MotionConfig } from "framer-motion";
import { PurchaseReceipt } from "@/components/purchase-receipt";

export function ReceiptPreview() {
  const [paid, setPaid] = useState(false);
  const [run, setRun] = useState(0);
  return (
    // Preview only: play the animation even when the OS asks for reduced motion.
    <MotionConfig reducedMotion="never">
    <div className="mx-auto max-w-3xl px-5 py-8">
      <div className="flex gap-2">
        <button type="button" id="pay" onClick={() => setPaid(true)} className="rounded-full bg-accent px-4 py-2 font-semibold text-accent-fg">
          Webhook: paid
        </button>
        <button type="button" onClick={() => { setPaid(false); setRun((r) => r + 1); }} className="rounded-full border border-line px-4 py-2">
          Reset
        </button>
      </div>
      <PurchaseReceipt
        key={run}
        tickets={paid ? 2 : null}
        data={{
          event: { title: "Subsol Sessions: Raze MC", when: "Wed 9 Dec, 20:00", city: "Cluj-Napoca" },
          ticket: { name: "Wave 2", price_cents: 16900 },
          qty: 2,
          extras: [{ name: "Subsol Sessions: Raze MC T-shirt", price_cents: 8900 }],
          promo: "BILETZEL10",
          orderId: "3f9a2c71-8b4e-4d10-9a6f-0c2e5b7d1e44",
          totalCents: 40770,
          discountCents: 4530,
          currency: "RON",
        }}
      />
    </div>
    </MotionConfig>
  );
}
