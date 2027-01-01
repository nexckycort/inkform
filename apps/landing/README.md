# Inkform landing

Astro renders Spanish and English pages to static HTML. The site uses local fonts and artwork. The interactive comparison uses the bundled Aurora illustration and an exported portrait stencil. The sleeve photograph is a generated illustration of the intended use, not a photographed client or an app screenshot.

Use Node 24 or later with pnpm from the repository root.

- `pnpm --filter @inkform/landing dev` starts development.
- `pnpm --filter @inkform/landing build` produces the static dist directory.
- `pnpm --filter @inkform/landing deploy` builds and publishes to the existing inkform-landing Cloudflare Pages project using an authenticated Wrangler session.

The canonical URL is https://inkform.evuo.cc/. The store policies live at /privacy/ and /privacidad/. The English page reuses docs/privacy.html. Update the Spanish translation whenever the policy changes. Publish download links only after their public store records are available.

The Deploy landing workflow tests, builds and publishes changes from main. It uses the repository secrets CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN only during the deploy step. For rotation, create a Cloudflare Pages Edit token for the hosting account, update the token secret, then dispatch the workflow on main. DNS access is not required for deployment. The direct Pages URL remains https://inkform-landing.pages.dev/.
