# Artist portfolio & art shop — demo build

A gallery-style portfolio and storefront branded as **Balloon Connect Photography**. Its structure, layout and interactions follow the reference analysed in [`DESIGN-SPEC.md`](./DESIGN-SPEC.md). Every name, painting, price and piece of copy is a placeholder. None of the reference artist's work, portrait, wordmark or writing is included.

Stack: Next.js 14 (App Router, static export) · TypeScript · Tailwind CSS · Framer Motion · Playwright. Fonts are self-hosted via `@fontsource`.

## Setup & run
```bash
npm install
npm run dev            # http://localhost:3000
npm run build          # static site → ./out
```

## Tests
```bash
npx playwright install chromium      # or set CHROME_PATH to a local Chrome
npm run test:e2e                     # 25 tests × 5 viewports (1440, 1024, 768, 390, 375)
```
The suite builds the site, serves `./out` and checks that every page renders without errors or horizontal overflow. It also covers navigation, the mobile menu, wheel-panning on the home artwall, Work → collection → artwork → back, the cart (add, subtotal, remove, empty state, honest checkout), the notify form on coming-soon works, sold works, gallery dots, the contact and account forms, cookie settings and hover zoom. Full-page screenshots go to `test-results/shots/`.

## Deploying to production
- **Vercel:** import the repo and deploy. No config is needed. Set the env vars below in Project → Settings → Environment Variables.
- **Any static host** (Netlify, Cloudflare Pages, S3): run `npm run build` and upload `./out`.
- If you add server features (an API route for forms, or Shopify server calls), remove `output: "export"` from `next.config.mjs` and deploy as a Node/Vercel app.

## Editing content
Everything lives in **`src/data/catalog.ts`**:
- `site`: artist name, tagline ("Paintings — City, Country"), announcement, email, Instagram and TikTok links, Work intro.
- `collections`: number, title, description.
- `artworks`: title, collection, year, medium, size, `status` (`available` / `coming-soon` / `sold`), `price` (originals that are available), `note` (e.g. "Prints from March 2027"), `originalStatus`, two description paragraphs.
- About copy is in `src/app/about/page.tsx`. Policy pages are in `src/app/{press,shipping-returns,privacy,terms}/page.tsx`.

## Placeholders and what must be configured before launch
| Item | Current state | To go live |
|---|---|---|
| Artwork images | Generated SVG placeholders (cover, details, room mockup) | Add real photos and swap `<PlaceholderArt>` for `next/image` in `PlaceholderArt.tsx`'s call sites |
| Portrait | Greyscale placeholder | Supply a photo the artist owns or has licensed |
| All copy, prices, sizes, dates | Marked `[Placeholder]` or invented for the demo | Replace with confirmed facts only |
| Checkout | Disabled. It explains that it isn't connected, and no payment is faked | Set `NEXT_PUBLIC_CHECKOUT_URL` (Stripe Payment Link / Shopify checkout), or integrate the Shopify Storefront API cart |
| Prints | Not sold (only originals) | Add print variants and quantity limits in `src/lib/cart.tsx` and on the product page |
| "Notify me" and contact forms | Validate, then show a "demo, nothing sent" confirmation | Set `NEXT_PUBLIC_CONTACT_ENDPOINT` and wire the notify form to your email tool |
| Accounts | UI and validation only | Connect Shopify customer accounts or another auth provider in `AccountForms.tsx` |
| Cookie consent | Stores the choice locally. No analytics are installed | Use your store's consent tool before adding analytics |
| Press / Shipping / Privacy / Terms | Placeholder text | Write them, and have policies reviewed for your country |

## What's approximate
See the "Uncertain or not inspected" section of `DESIGN-SPEC.md`. The reference was measured at about 800px wide, so 1440px layouts are scaled from its fluid type and spacing. The Contact, Account and Cart page layouts are extrapolated. The homepage artwall's physics (easing and tilt strength) are tuned by eye. None of this has been pixel-compared against the reference.
