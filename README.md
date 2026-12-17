# YouDrama

YouDrama is a mobile-first Chinese short-drama web app. The original interface in `index.html` remains the visual foundation; the integration layer connects it to Cloudflare Workers and D1.

## Stack
- Cloudflare Workers API + same-origin app delivery
- Cloudflare D1 database: `youdrama_db`
- External video providers (YouTube and permitted embed providers)
- External poster/thumbnail URLs (no R2 dependency)
- PWA manifest and service worker

## Build and deploy
```bash
node scripts/build-worker.mjs
npx wrangler deploy
```

## Worker bindings and secrets
- D1 binding `DB` → `youdrama_db`
- Secret `ADMIN_SETUP_TOKEN`: one-time first-admin activation code
- Secret `YOUTUBE_API_KEY`: optional YouTube Data API v3 key for server-side discovery

Set secrets with `npx wrangler secret put ADMIN_SETUP_TOKEN` and `npx wrangler secret put YOUTUBE_API_KEY`.

## Media without R2
YouDrama does not require Cloudflare R2. Poster and thumbnail fields store HTTPS URLs from an external image host or provider. Videos are played from YouTube or other permitted embed providers. Direct file uploads to YouDrama are intentionally not enabled.

## Admin setup
1. Set `ADMIN_SETUP_TOKEN` as a Worker secret.
2. Open YouDrama → Akun → Buka Dashboard Admin.
3. Enter the one-time setup token, owner email, and a strong password (12+ characters).
4. After first-admin creation, bootstrap is permanently closed by the database check. Remove or rotate the setup secret afterward.

Passwords are PBKDF2-SHA256 hashed server-side. Sessions are opaque, stored hashed in D1, and sent in Secure, HttpOnly, SameSite=Strict cookies. Admin mutations require a valid session and same-origin requests.

## Video source policy
Only publish videos you own, have licensed, or whose provider explicitly permits embedding. YouTube API results are discovery suggestions and are not automatically published. Unverified content stays as a draft.
