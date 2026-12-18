# SARVADHARA TRAVELS — website

Premium airline-style static site (maroon + gold on cream). No backend payments.

## Brand

Display name: **Sarvadhara Travels** (wordmark: SARVADHARA TRAVELS).  
Live site: https://sarvadharatravels.in (GitHub Pages, see `CNAME`).

## Contact (`assets/app.js` → `CONTACT`)

- `email` — shown + FormSubmit target (currently info@sarvadharatravels.in)
- `phoneDisplay` / `phoneE164` / `whatsappEnabled` — leave empty/`false` to hide; fill to re-enable

## Palette

Edit CSS variables at the top of `assets/styles.css` (`--accent`, `--accent-2`, `--bg`, `--bg-soft`).

## Enquiry form

Posts to FormSubmit (`_subject`, `_captcha false`, `_template table`, `_next` → `#thank-you`).

## Private invoice

`invoice-x7k2.html` is noindex and omitted from the sitemap.

## Free hosting (₹0)

Static files only. Prefer Cloudflare Pages / Netlify / GitHub Pages (free tiers).
