import type { Metadata } from "next";
import { T } from "@/lib/i18n";
import TextPage from "@/components/TextPage";
import { site } from "@/data/catalog";

export const metadata: Metadata = {
  title: "Terms",
  description: "Booking terms for Balloon Connect Photography: estimates, confirmation, payment schedule and offers.",
};

export default function Terms() {
  const mail = <a href={`mailto:${site.email}`}>{site.email}</a>;
  const v = { a: site.artist };
  return (
    <TextPage title="Booking terms" eyebrow="Policies">
      <p><T v={v}>{"These terms describe how booking a shoot with {a} works."}</T></p>
      <h2><T>Estimates and quotations</T></h2>
      <p>
        <T v={v}>{"Packages and the totals shown by the package builder and the chat are estimates, not a confirmed booking. {a} confirms availability for your date, the final price and what is included on WhatsApp before a booking is accepted."}</T>
      </p>
      <h2><T>Payment schedule</T></h2>
      <p><T>The estimate shows the payment split — a booking advance (10%), photo delivery (50%), video and album layout (30%) and album and frame delivery (10%) — so you can plan ahead. The exact amounts and dates are confirmed in your quotation.</T></p>
      <h2><T>Offers</T></h2>
      <p><T v={v}>{"Website offers, such as the 5% offer, are confirmed by {a} on WhatsApp and may apply only to new bookings. {a} will tell you if any conditions apply."}</T></p>
      <h2><T>Cancellation, rescheduling and image use</T></h2>
      <p><T v={v}>{"Cancellation and rescheduling terms, and how photographs and films may be used and shared, are agreed with {a} when you confirm your booking."}</T></p>
      <h2><T>Contact</T></h2>
      <p><T v={{ p: site.phone, m: mail }}>{"Questions about these terms: WhatsApp {p} or {m}."}</T></p>
    </TextPage>
  );
}
