import type { Metadata } from "next";
import { T } from "@/lib/i18n";
import TextPage from "@/components/TextPage";
import { site } from "@/data/catalog";

export const metadata: Metadata = {
  title: "Privacy",
  description: "How Balloon Connect Photography handles your enquiry details, WhatsApp number and browser storage.",
};

export default function Privacy() {
  const mail = <a href={`mailto:${site.email}`}>{site.email}</a>;
  return (
    <TextPage title="Privacy policy" eyebrow="Policies">
      <p><T>This page explains what happens to your details when you use the Balloon Connect Photography website. It is written to match how the site works today.</T></p>
      <h2><T>What you share with us</T></h2>
      <p>
        <T v={{ a: site.artist, p: site.phone }}>{"When you use the contact form, the 5% offer, the package builder or the chat, the details you enter (name, email, WhatsApp number, event details and message) are put into a WhatsApp message to {a} ({p}) that you send yourself. Nothing is saved on this website's servers. WhatsApp (Meta) handles the message under its own terms and privacy policy."}</T>
      </p>
      <h2><T>How we use it</T></h2>
      <p><T>We use your details only to reply to your enquiry, prepare a quotation, confirm availability and manage your booking. We do not sell your details.</T></p>
      <h2><T>Stored in your browser</T></h2>
      <p>
        <T>The site saves a few items in your own browser: your unfinished package, your cookie choice and whether the offer pop-up has been shown. They never leave your device and can be cleared by deleting this site's data in your browser.</T>
      </p>
      <h2><T>Cookies and analytics</T></h2>
      <p>
        <T>No analytics or advertising tools are active at the moment. If they are added later, they will load only after you choose “Accept” in the cookie banner. Use “Cookie settings” in the footer to change your choice.</T>
      </p>
      <h2><T>Third-party content</T></h2>
      <p><T>Some films and reels are shown from Instagram. Playing them may set cookies from Instagram, under Instagram's own policies.</T></p>
      <h2><T>Your choices</T></h2>
      <p><T v={{ m: mail }}>{"To see, correct or delete details you have sent us, message us on WhatsApp or write to {m}."}</T></p>
    </TextPage>
  );
}
