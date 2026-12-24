import type { Metadata } from "next";
import GuestGallery from "@/components/account/GuestGallery";

export const metadata: Metadata = {
  title: "Photo gallery",
  description: "Open the shared Balloon Connect Photography gallery.",
  robots: { index: false, follow: false },
};

export default function GalleryPage() {
  return <GuestGallery />;
}
