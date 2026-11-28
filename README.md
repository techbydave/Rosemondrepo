# RON Family Agape Counselling Solutions — website

Redesigned marketing site for **RON Family Agape Counselling Solutions** (Rosemond Owusu Nyarko, RSW — Brampton, Ontario).
Replaces the WordPress site at ronfamilyagapecounsellingsolutions.com. The client dashboard will live in a separate repo; this site has no login.

## Stack

Plain HTML, CSS and JavaScript with no build step, so it runs anywhere (GitHub Pages, Netlify, Vercel, cPanel).

```
index.html                 Home: hero, about, services, approach (CBT), process, hours, policies, booking
privacy.html               Privacy policy
book-appointment/          Redirects the old /book-appointment/ URL to the booking form
css/styles.css             All styles (brand colours in :root)
js/main.js                 Animations and interactions
assets/                    Logo + favicon (SVG)
```

## Run locally

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

## Address

Live now (free GitHub address): **https://techbydave.github.io/Rosemondrepo/**
Published by GitHub Pages from `main` (root folder). Every push to `main` updates the site within a minute or two.

The canonical tags, `sitemap.xml`, `robots.txt` and the structured data in `index.html` all use this address.

### Moving to a custom domain later (e.g. ronagapecounselling.com)

1. Buy the domain.
2. In the repo: Settings → Pages → *Custom domain* → enter it (this adds a `CNAME` file).
3. At the registrar, add DNS records:
   - `A` records for `@` → `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`
   - `CNAME` record for `www` → `techbydave.github.io`
4. Once the DNS check passes, tick **Enforce HTTPS**.
5. Replace `https://techbydave.github.io/Rosemondrepo` with the new domain in `index.html`, `privacy.html`, `sitemap.xml` and `robots.txt`.
6. To keep Google rankings from the old WordPress site (ronfamilyagapecounsellingsolutions.com): keep that domain, 301-redirect every old URL to the new site (`/book-appointment/` → `/#book`), and use Google Search Console's *Change of address* tool.

## Features

- Animated hero (word-by-word headline, morphing blobs, breathing heart orb, floating cards)
- Live "Open now / Opens Tuesday 6 pm" status calculated in Toronto time, with today highlighted in the hours table
- Filterable services grid with tilt and glow on hover
- Animated CBT cycle diagram (thoughts, feelings, behaviours)
- Scroll-driven "How it works" timeline, scroll progress bar, active nav link
- Accessible accordion for policies, mobile menu, skip link, `prefers-reduced-motion` support
- Booking form that opens the visitor's email app with a pre-filled request to Ronfamily.agape@outlook.com (no server needed)

## Easy upgrades

- **Photo of Rosemond:** add `assets/rosemond.jpg` and replace the `portrait__monogram` div in `index.html` with
  `<img src="assets/rosemond.jpg" alt="Rosemond Owusu Nyarko">`.
- **LinkedIn:** the old site had a LinkedIn icon with no link; add the profile URL to the footer when available.
- **Form without email app:** swap the form's submit handler for a service like Formspree or the future dashboard API.

## Dashboard and bookings (Nov 2026)

```
dashboard/                     Rosemond's private dashboard (ronagapecounselling.com/dashboard/)
  index.html, dashboard.css/js  Requests, visits, email, flyers & cards, Google links
  downloads/                   Flyer and business card PDFs
js/config.js                   Supabase URL + anon key (shared by site and dashboard)
supabase/setup.sql             Tables, security rules and visit-stat functions (run once)
supabase/functions/send-booking-email/   Edge Function that emails clients via Resend
```

- Booking form: saves to Supabase when `js/config.js` is filled in; otherwise it opens the visitor's email app as before.
- Visit counter: no cookies, no IP addresses; skipped when the browser sends Do Not Track.
- Preview the dashboard with sample data: open `dashboard/?demo`.
- Full setup steps (domain, Supabase, Zoho Mail, Resend, Google) are in the setup guide doc.
