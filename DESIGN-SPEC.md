# Design specification — reference analysis

Reference: https://ruthgriffioen.art/ (inspected 28 Nov 2026 at ~800px desktop and 375px mobile, through page text, computed styles and screenshots).
This build copies the reference's **structure, layout and interaction patterns**. All names, copy and artwork are fictional placeholders. None of the reference's paintings, portrait, wordmark or writing are used.

## Tokens (read from the reference's `:root` CSS variables)
| Token | Value | Use |
|---|---|---|
| ink | `#111111` | text, primary buttons |
| paper | `#ffffff` | page background |
| muted | `#6f6f6f` | secondary text |
| line | `rgba(17,17,17,.12)` | hairlines |
| soft | `#f8f1eb` | tile background, "The original" panel |
| accent | `#4d1224` (burgundy) | button hover, Notify button, mobile menu |
| accent-light | `#c77b8c` | italic highlight words |
| highlight | `#f55a3a` (orange-red) | diamond markers, active-nav underline, collection numbers |
| Display font | Playfair Display 400 | wordmark, titles, mobile-menu links |
| Body font | Inter 400/500 | UI, body; labels are 11–13px uppercase with 0.1–0.3em tracking |
| Script | Caveat 500 | handwritten note on the About portrait |
| Easing | `cubic-bezier(.22,1,.36,1)` | almost all transitions |
Type scale is fluid (`clamp`). The largest step is about 10rem.

## Header
Fixed, transparent and 3 columns: serif wordmark on the left, centred nav (Home · Work · About; small uppercase, with a thin orange underline on the active item), and on the right Account, Cart with a round counter, and a black "Contact me" button with a pulsing orange diamond. On product pages a soft blur sits behind the header. On mobile: wordmark, Account, Cart and a burger.

## Mobile menu
A full-screen burgundy panel with faint concentric-circle line art. Large centred Playfair links, with the active one in italic. Account and Cart sit below, then a "Follow" row with text links.

## Home ("artwall")
- The page doesn't scroll. A fixed, full-viewport wall of artwork tiles in about 4 rows, with a 64px gap. Tiles are a fixed height (~34vh) with mixed widths, each painting shown as cover / room mockup / detail crop.
- Mouse wheel, trackpad and drag pan the wall diagonally: rows move on x, the stage moves on y. The wall wraps infinitely and the stage tilts slightly in 3D according to velocity.
- Edges: three stacked backdrop-blur layers masked toward the edges, plus a white radial vignette.
- A fixed centred title: the wordmark letters drop in with a slight rotation (staggered at about 45ms each), with an uppercase tracked line underneath ("Paintings — <place>").
- Tile hover: soft drop shadow, image scales to 1.04, and a white caption tag ("Title · Status") slides up.
- Bottom left: a collection announcement with an orange diamond, then a footer link row. Bottom right: "Follow my work" and round social icon buttons.

## Work / collections
A huge "Work" title on the left and a short intro on the right, then a hairline. For each collection: an orange two-digit number, a Playfair title, a "View all N" uppercase underline link, and a description. Cards scroll horizontally in a row, each with an image (~4:5), a white status tag with a diamond at top left, and underneath it the serif title on the left and the status on the right.

## Artwork detail
- A full-width image carousel with dot pagination and a "Full view" label. Views are the full painting, detail crops and room mockups.
- Breadcrumb "Work / Collection", a huge serif title, and two description paragraphs.
- A status line (diamond, status, availability note).
- **Coming soon:** a "Be the first to know" notify form (email field plus a burgundy "Notify me" button and fine print).
- Reference products show no price or add-to-cart while they're coming soon. Available works in this build add a price, quantity and Add to cart, as the brief asks.
- "The original" panel on the soft background: Size, Year, Medium and Status in a 2-column grid, with an italic note.
- Print properties (paper / canvas) and Shipping & returns as static text sections.

## About
A centred portrait with a handwritten "hi, I'm …" note, then an "About me" eyebrow, a huge name, a lead paragraph in serif with one italic accent-light phrase, and body text. Below that: a numbered timeline (01 Then · 02 Next · 03 Now), a pull-quote, and CTAs for "See the work" and "Follow on Instagram".

## Footer (pages other than home)
Announcement line, a links row (Press · Shipping & returns · Privacy · Terms · Cookie settings), "Follow my work" and round icons.

## Uncertain or not inspected
- Exact pixel sizes at 1440px. The inspection ran at about 800px, so wider layouts are scaled from the clamp values.
- Contact, Press, Account and Cart page layouts: only their text and links were read, so the layouts here are extrapolated from the shared system.
- Page-transition behaviour between routes wasn't confirmed. This build uses a soft fade only, and adds no loader or custom cursor.
- The reference uses Lenis smooth scroll. This build uses native scrolling plus the artwall's own wheel handling.
- The third-party award badge isn't reproduced.
