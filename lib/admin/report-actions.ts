"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin/server";
import { chargeNextInstalment } from "@/lib/instalments";

/** Instalments report: charge a plan's next instalment now (before its due date). Admin only. */
export async function chargeInstalmentNow(planId: string) {
  await requireAdmin();
  if (!z.string().uuid().safeParse(planId).success) return { ok: false, status: "invalid", error: "invalid plan" };
  const r = await chargeNextInstalment(planId, { force: true });
  revalidatePath("/admin/reports/instalments");
  return r;
}
