import type { Metadata } from "next";
import AccountPortal from "@/components/account/AccountPortal";

export const metadata: Metadata = {
  title: "Customer login",
  description: "Sign in to see your Balloon Connect Photography order progress, status and payment.",
  robots: { index: false, follow: false },
};

export default function Account() {
  return <AccountPortal />;
}
