import type { Metadata } from "next";
import { UnlockForm } from "./UnlockForm";

// صفحة عامة لا تكشف اسم التطبيق ولا محتواه
export const metadata: Metadata = {
  title: "صفحة خاصة",
  robots: { index: false, follow: false },
};

export default function UnlockPage() {
  return <UnlockForm />;
}
