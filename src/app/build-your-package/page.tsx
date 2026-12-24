import type { Metadata } from "next";
import PackageExperience from "@/components/package/PackageExperience";

export const metadata: Metadata = {
  title: "Build Your Package",
  description:
    "Browse Balloon Connect Photography packages, or chat with our assistant to build a custom package, get an instant quotation and book on WhatsApp.",
};

export default function BuildYourPackagePage() {
  return <PackageExperience />;
}
