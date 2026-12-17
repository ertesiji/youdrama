# YouDrama

YouDrama is a mobile-first Chinese short-drama web app. The original interface in `index.html` remains the visual foundation; the integration layer connects it to Cloudflare Workers and D1.

## Stack
- Cloudflare Workers API + same-origin app delivery
- Cloudflare D1 database: `youdrama_db`
- Optional Cloudflare R2 bucket: `youdrama-media` (enable R2 first)
- PWA manifest and service worker

## Build and deploy
```bash
node scripts/build-worker.mjs
npx wrangler deploy
```

## Worker bindings and secrets
- D1 binding `DB` → `youdrama_db`
- Optional R2 binding `MEDIA` → `youdrama-media`
- Secret `ADMIN_SETUP_TOKEN`: one-time first-admin activation code
- Secret `YOUTUBE_API_KEY`: optional YouTube Data API v3 key

Set secrets with `npx wrangler secret put ADMIN_SETUP_TOKEN` and `npx wrangler secret put YOUTUBE_API_KEY`.

## Admin setup
1. Set `ADMIN_SETUP_TOKEN` as a Worker secret.
2. Open YouDrama → Akun → Buka Dashboard Admin.
3. Enter the one-time setup token, owner email, and a strong password (12+ characters).
4. After first-admin creation, bootstrap is permanently closed by the database check. Remove or rotate the setup secret afterward.

Passwords are PBKDF2-SHA256 hashed server-side. Sessions are opaque, stored hashed in D1, and sent in Secure, HttpOnly, SameSite=Strict cookies. Admin mutations require a valid session and same-origin requests.

## Video source policy
Only publish videos you own, have licensed, or whose provider explicitly permits embedding. YouTube API results are discovery suggestions and are not automatically published. Unverified content stays as a draft.

## R2
Enable R2 in the Cloudflare dashboard and create bucket `youdrama-media`, then add the R2 binding. Until then, poster uploads remain disabled; D1 and API features work.
