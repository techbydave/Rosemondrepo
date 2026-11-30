# RON Family Agape Counselling Solutions — website

Redesigned marketing site for **RON Family Agape Counselling Solutions** (Rosemond Owusu Nyarko, RSW — Brampton, Ontario).
Replaces the WordPress site at ronfamilyagapecounsellingsolutions.com. The public site has no login; Rosemond's private dashboard lives in `dashboard/`.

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

Live at **https://ronagapecounselling.com/** (custom domain registered at Namecheap, set in `CNAME`).
Published by GitHub Pages from `main` (root folder). Every push to `main` updates the site within a minute or two.

The canonical tags, `sitemap.xml`, `robots.txt` and the structured data in `index.html` all use this address.

To keep Google rankings from the old WordPress site (ronfamilyagapecounsellingsolutions.com): keep that domain, 301-redirect every old URL to the new site (`/book-appointment/` → `/#book`), and use Google Search Console's *Change of address* tool.

## Email

`rose@ronagapecounselling.com` uses Namecheap's free email forwarding to Rosemond's Outlook inbox.

## Features

- Animated hero (word-by-word headline, morphing blobs, breathing heart orb, floating cards)
- Live "Open now / Opens Tuesday 6 pm" status calculated in Toronto time, with today highlighted in the hours table
- Filterable services grid with tilt and glow on hover
- Animated CBT cycle diagram (thoughts, feelings, behaviours)
- Scroll-driven "How it works" timeline, scroll progress bar, active nav link
- Accessible accordion for policies, mobile menu, skip link, `prefers-reduced-motion` support
- Booking form that saves requests to Supabase for the dashboard, falling back to the visitor's email app

## Easy upgrades

- **LinkedIn:** the old site had a LinkedIn icon with no link; add the profile URL to the footer when available.

## Professional rules (RSW)

Rosemond is a Registered Social Worker, so all marketing must follow the OCSWSSW Standards of Practice, Principle VII. Under 7.1.2, do not add review requests, testimonials, or "like/share" prompts to the site, dashboard or social posts.

## Dashboard and bookings (Nov 2026)

```
dashboard/                     Rosemond's private dashboard (ronagapecounselling.com/dashboard/)
  index.html, dashboard.css/js  Requests, visits, email, flyers & cards, Google links
  downloads/                   Flyer and business card PDFs
design/                        Flyer + card sources (HTML); run design/build.sh to rebuild the PDFs
js/config.js                   Supabase URL + anon key (shared by site and dashboard)
supabase/setup.sql             Tables, security rules and visit-stat functions (run once)
supabase/practice.sql          Services, clients and appointments + request-to-appointment sync (run after setup.sql)
dashboard/practice.js          Appointments (list + calendar), Clients, Insights and Services tabs
supabase/functions/send-booking-email/   Edge Function that emails clients via Resend
```

- Booking form: saves to Supabase when `js/config.js` is filled in; otherwise it opens the visitor's email app as before.
- Visit counter: no cookies, no IP addresses; skipped when the browser sends Do Not Track.
- Preview the dashboard with sample data: open `dashboard/?demo`.
- Practice manager (replaces Amelia): confirming a website request creates the client and appointment automatically; appointments can also be added by hand. Insights shows appointments, new vs returning clients, earnings (paid/unpaid) and occupancy against her opening hours. Fees are set in the Services tab and start at $0.
- Full setup steps (domain, Supabase, email forwarding, Resend, Google) are in the setup guide doc.
