import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { site, telLink, waLink } from "@/data/catalog";
import { ImageReveal, Reveal, SplitText } from "@/components/AnimationWrapper";

import { T } from "@/lib/i18n";

export const metadata: Metadata = {
  title: "About",
  description:
    "Meet Vignesh, founder of Balloon Connect Photography — weddings, maternity, newborn, kids and family celebrations all over Tamil Nadu and Bangalore.",
};

const EXPERIENCE = [
  "Wedding & Reception Photography",
  "Candid Photography & Cinematography",
  "Engagement & Pre-Wedding Shoots",
  "Maternity & Baby Shower Photography",
  "Newborn & Kids Photography",
  "Birthday & Family Celebrations",
  "Puberty & Tonsure Functions",
  "Glamour & Model Portfolio Photography",
];

const JOURNEY = [
  {
    n: "01",
    title: "The Beginning",
    sub: "Where it all started",
    text: [
      "Balloon Connect Photography began with a passion for creativity, photography and storytelling. I wanted to create more than just photographs — to capture genuine emotions, beautiful details and unforgettable moments that families could revisit for generations.",
      "Starting with photography assignments around Coimbatore, I gradually developed BCP into a service covering different celebrations and life events. Every booking, every client and every photoshoot has been an important part of this journey.",
    ],
  },
  {
    n: "02",
    title: "Growing Through Experience",
    sub: "Every moment matters",
    text: [
      "Over the years, I've had the opportunity to work across different photography categories, understand client expectations and continuously improve my creative approach.",
      "I believe that the best photographs come from understanding people, building trust and capturing moments naturally.",
    ],
    list: EXPERIENCE,
  },
  {
    n: "03",
    title: "Today & Beyond",
    sub: "The BCP vision",
    text: [
      "Today, Balloon Connect Photography continues to grow, serving clients all over Tamil Nadu and Bangalore. Our focus is to deliver beautiful photography, thoughtfully edited images, quality albums and cinematic memories.",
      "As we grow, we're expanding our creative possibilities through indoor photoshoots, maternity concepts, kids photography and personalised photography experiences — building BCP into a trusted brand that families can confidently choose for every important milestone.",
    ],
  },
];

const DIFFERENT = [
  ["Emotion First", "We focus on genuine expressions, natural moments and real emotions rather than just poses."],
  ["Creative Perspective", "Our creative background helps us approach every photograph with attention to composition, colour and visual storytelling."],
  ["Personal Attention", "Every client and celebration is different. We take time to understand your expectations and photography requirements."],
  ["Memories That Last", "From digital photographs to beautifully designed albums and cinematic films, we create memories you can revisit for years."],
];

const CITIES = ["Coimbatore", "Tiruppur", "Pollachi", "Erode", "Palani", "Bangalore"];

export default function AboutPage() {
  return (
    <div className="px-[var(--gutter)] pt-[calc(var(--header-h)+2.5rem)]">
      {/* Founder portrait + handwritten note */}
      <div className="relative mx-auto w-[min(72vw,340px)]">
        <ImageReveal className="relative aspect-[637/800] overflow-hidden rounded-[4px] bg-bone">
          <Image
            src="/about/vignesh-founder.webp"
            alt="Vignesh, founder of Balloon Connect Photography, holding a camera"
            width={637}
            height={800}
            priority
            className="h-full w-full object-cover"
          />
        </ImageReveal>
        <Reveal delay={0.6} className="absolute -right-6 -top-7 rotate-[-6deg] sm:-right-20">
          <p className="font-script text-[clamp(1.4rem,1.2rem+1vw,2rem)] text-flame"><T>hi, I'm Vignesh</T></p>
          <svg aria-hidden width="60" height="30" viewBox="0 0 60 30" className="-mt-1 ml-2 text-flame">
            <path d="M58 4 C40 6 20 12 6 26 M6 26 l2 -9 M6 26 l9 -2" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" />
          </svg>
        </Reveal>
      </div>

      {/* Intro */}
      <section className="mx-auto mt-16 max-w-[780px]">
        <Reveal><p className="eyebrow"><T v={{ a: site.artist }}>{"About {a}"}</T></p></Reveal>
        <h1 className="display-l mt-4 font-display"><SplitText text="Every Picture Has a Story. We Make It Last Forever." /></h1>
        <Reveal delay={0.15}>
          <p className="lead mt-8 font-display">
            <T v={{ b: <em className="text-blush">Balloon Connect Photography</em> }}>{"Hello! I'm Vignesh, the founder of {b} (BCP)."}</T>
          </p>
          <div className="mt-8 space-y-4 text-[15px] leading-relaxed text-mute">
            <p><T>I'm a creative professional and passionate photographer who believes that every photograph should tell a story, preserve an emotion and bring back a beautiful memory.</T></p>
            <p><T>What started as a photography passion has grown into Balloon Connect Photography — a photography service dedicated to capturing life's most meaningful celebrations.</T></p>
            <p>
           <T v={{ s: <strong className="font-medium text-ink"><T>photography isn't just about taking pictures; it's about preserving moments that can never happen again.</T></strong> }}>{"For the past three years, I've been building BCP with one simple belief: {s}"}</T>
            </p>
            <p><T>From weddings and engagements to maternity, newborn and family celebrations, every assignment gives us an opportunity to create something meaningful.</T></p>
          </div>
        </Reveal>
      </section>

      {/* My journey — numbered */}
      <section className="mx-auto mt-24 max-w-[1100px]" aria-labelledby="journey-h">
        <Reveal><p id="journey-h" className="eyebrow mb-6"><T>My journey</T></p></Reveal>
        <ol className="grid gap-px overflow-hidden rounded-[4px] bg-line md:grid-cols-3">
          {JOURNEY.map((t, i) => (
            <Reveal as="li" key={t.n} delay={i * 0.08} className="bg-paper p-6 md:p-8">
              <span className="text-[13px] tracking-label text-flame">{t.n}</span>
              <h2 className="mt-3 font-display text-[clamp(1.6rem,1.3rem+1.2vw,2.4rem)] leading-tight"><T>{t.title}</T></h2>
              <p className="mt-1 text-[12px] uppercase tracking-label text-mute"><T>{t.sub}</T></p>
              <div className="mt-4 space-y-3 text-[15px] leading-relaxed text-mute">
                {t.text.map((p, k) => <p key={k}><T>{p}</T></p>)}
              </div>
              {t.list && (
                <ul className="mt-4 space-y-1.5 text-[14px]">
                  {t.list.map((x) => (
                    <li key={x} className="flex gap-2.5"><span className="diamond mt-[0.5em]" /><T>{x}</T></li>
                  ))}
                </ul>
              )}
            </Reveal>
          ))}
        </ol>
      </section>

      {/* What makes BCP different */}
      <section className="mx-auto mt-28 max-w-[1100px]" aria-labelledby="diff-h">
        <h2 id="diff-h" className="display-m font-display"><SplitText text="What makes BCP different?" /></h2>
        <div className="mt-10 grid gap-8 sm:grid-cols-2">
          {DIFFERENT.map(([t, d], i) => (
            <Reveal key={t} delay={i * 0.06} className="border-t border-line pt-5">
              <h3 className="font-display text-2xl"><T>{t}</T></h3>
              <p className="mt-2 text-[15px] leading-relaxed text-mute"><T>{d}</T></p>
            </Reveal>
          ))}
        </div>
      </section>

      {/* Founder's note */}
      <section className="mx-auto mt-28 max-w-[900px] text-center">
        <Reveal><p className="eyebrow"><T>A little note from the founder</T></p></Reveal>
        <blockquote className="mt-6">
          <p className="display-m font-display italic">
            <SplitText text="“Some of life's most beautiful moments happen in just a few seconds.”" />
          </p>
          <Reveal delay={0.2}>
            <div className="mx-auto mt-8 max-w-[62ch] space-y-4 text-[15px] leading-relaxed text-mute">
              <p><T>A smile, a tear, a glance or a hug — these little moments become priceless memories. At Balloon Connect Photography, my goal is simple: to capture those moments with creativity, care and honesty.</T></p>
              <p><T>Thank you for trusting BCP to become a part of your beautiful stories. Every booking, every smile and every recommendation motivates us to grow.</T></p>
            </div>
            <footer className="mt-6 text-[13px] uppercase tracking-label"><T v={{ a: site.artist }}>{"— Vignesh, Founder, {a}"}</T></footer>
          </Reveal>
        </blockquote>
      </section>

      {/* Let's create memories together */}
      <section className="mx-auto mt-28 max-w-[1100px] rounded-[6px] bg-bone px-6 py-12 text-center md:px-12 md:py-16" aria-labelledby="cta-h">
        <h2 id="cta-h" className="display-m font-display"><SplitText text="Let's Create Memories Together" /></h2>
        <Reveal delay={0.15}>
          <p className="mx-auto mt-4 max-w-[56ch] text-[15px] leading-relaxed text-mute">
            <T>Your wedding, your baby's first moments, your family celebration or your personal milestone — every story deserves to be remembered. Let's make your moments unforgettable.</T>
          </p>
          <p className="mt-6 font-display text-xl italic"><T>Preview. Smile. Refer.</T></p>
          <ul className="mt-6 flex flex-wrap justify-center gap-x-4 gap-y-1 text-[12px] uppercase tracking-label text-mute">
            {CITIES.map((c, i) => <li key={c}>{i > 0 && <span aria-hidden className="mr-4">·</span>}<T>{c}</T></li>)}
          </ul>
          <div className="mt-8 flex flex-wrap justify-center gap-x-6 gap-y-2 text-[15px]">
            <a href={telLink} className="link-underline">{site.phone}</a>
            <a href={`mailto:${site.email}`} className="link-underline">{site.email}</a>
            <a href={site.instagram} target="_blank" rel="noreferrer" className="link-underline">{site.instagramHandle}</a>
          </div>
          <div className="mt-10 flex flex-wrap justify-center gap-4">
            <a href={waLink("Hi Vignesh, I'd like to book a photoshoot with Balloon Connect Photography.")} target="_blank" rel="noreferrer" className="btn-primary !min-h-[52px] !px-9">
              <span className="diamond diamond-pulse" /> <T>Chat on WhatsApp</T>
            </a>
            <Link href="/collections/" className="btn-ghost !min-h-[52px] !px-9"><T>See the work</T></Link>
            <a href={site.instagram} target="_blank" rel="noreferrer" className="btn-ghost !min-h-[52px] !px-9"><T>Follow on Instagram</T></a>
          </div>
          <p className="mt-10 text-[12px] uppercase tracking-wide text-ink"><T>Let's connect. Let's capture. Let's create memories.</T></p>
        </Reveal>
      </section>
    </div>
  );
}
