import { notFound } from "next/navigation";
import { ReceiptPreview } from "./preview";

// Local-only preview of the post-purchase receipt printer (404 in production).
export default function ReceiptDevPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <ReceiptPreview />;
}
