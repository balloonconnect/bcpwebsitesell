import type { Metadata } from "next";
import { site, telLink, waLink } from "@/data/catalog";
import Social from "@/components/Social";
import ContactForm from "@/components/ContactForm";
import { Reveal, SplitText } from "@/components/AnimationWrapper";
import { T } from "@/lib/i18n";

export const metadata: Metadata = {
  title: "Contact",
  description: "Contact Balloon Connect Photography on WhatsApp, phone or email to book a wedding, maternity, baby or celebration shoot anywhere in Tamil Nadu or in Bangalore.",
};

export default function ContactPage() {
  return (
    <div className="grid gap-16 px-[var(--gutter)] pt-[calc(var(--header-h)+3rem)] md:grid-cols-12">
      <div className="md:col-span-5">
        <Reveal><p className="label"><T>Contact</T></p></Reveal>
        <h1 className="display-l mt-4 font-display">
          <SplitText text="Contact me" />
        </h1>
        <Reveal delay={0.2}>
          <p className="mt-8 max-w-md text-[15px] leading-relaxed text-mute">
            <T>Questions about a shoot, a package or an album? Call or WhatsApp us, or send a message below.</T>
          </p>
          <dl className="mt-12 space-y-6 text-sm" data-testid="contact-details">
            <div><dt className="label"><T>Business name</T></dt><dd className="mt-1">{site.artist}</dd></div>
            <div><dt className="label">MSME</dt><dd className="mt-1" data-testid="contact-msme">{site.msme}</dd></div>
            <div><dt className="label"><T>Phone / WhatsApp</T></dt><dd className="mt-1 flex flex-wrap gap-x-4"><a href={telLink} className="link-underline">{site.phone}</a><a href={waLink()} target="_blank" rel="noreferrer" className="link-underline"><T>Chat on WhatsApp ↗</T></a></dd></div>
            <div><dt className="label"><T>Service areas</T></dt><dd className="mt-1" data-testid="service-areas">{site.serviceAreas.map((a, i) => <span key={a}>{i > 0 && " · "}<T>{a}</T></span>)}</dd></div>
            <div><dt className="label"><T>Email</T></dt><dd className="mt-1"><a href={`mailto:${site.email}`} className="link-underline">{site.email}</a></dd></div>
            <div><dt className="label"><T>Instagram</T></dt><dd className="mt-1"><a href={site.instagram} target="_blank" rel="noreferrer" className="link-underline">{site.instagramHandle}</a></dd></div>
          </dl>
          <div className="mt-10"><Social /></div>
        </Reveal>
      </div>
      <Reveal delay={0.15} className="md:col-span-6 md:col-start-7">
        <ContactForm />
      </Reveal>
    </div>
  );
}
