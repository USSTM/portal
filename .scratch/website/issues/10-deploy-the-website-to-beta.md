# 10 — Deploy the website to beta

**What to build:** Automatic deployment to `beta.usstm.ca`. The website gets its own release path, separate from the Portal's. A person must create the DNS record.

**Blocked by:** 09 — Serve Pages from the website

**Status:** ready-for-agent

Spec: [`../spec.md`](../spec.md)

An agent can do this with the AWS CLI and infrastructure repository access. Ask a person before creating AWS resources, changing the server, or merging to the infrastructure `main` branch, which deploys immediately.

- [ ] CI builds and publishes an ARM64 website image.
- [ ] The website is its own Compose project on the shared `usstm-edge` network, following the infrastructure repository's "Adding an application" guide.
- [ ] It has its own Systems Manager document, release entry point, and narrowly scoped deploy role. It shares the existing deployment lock.
- [ ] A website-only change deploys without restarting the Portal or running migrations, and Portal-only changes do not restart the website.
- [ ] A failed website health check restores the previous website image.
- [ ] The proxy serves `beta.usstm.ca` with a suitable content security policy, and search engines are blocked.
- [ ] Free disk space and memory on the shared host are checked before the first release.
- [ ] Infrastructure routing tests, deployment tests, and `docs/production-deployment.md` are updated.

## Comments

Ticket 12 changed nothing in the release: the same settings, still no inline scripts or styles. The website now also reads `/api/v1/events` and `/api/v1/clubs`. `img-src` must allow the files bucket, or Club logos will not show.

Ticket 14 (contact form) needs, in the website's server environment:

- `POSTMARK_SERVER_TOKEN`, `CONTACT_FROM_EMAIL`, and `CONTACT_RECIPIENTS` (all or none). `CONTACT_PUBLIC_EMAIL` is optional.
- `TRUSTED_PROXIES`: the range of the `usstm-edge` network (`docker network inspect usstm-edge`), so that the rate limit sees each visitor. Caddy must keep replacing `X-Forwarded-For`, which it does unless `trusted_proxies` is set.
- Outbound HTTPS from the website container to `api.postmarkapp.com`.
- `WEBSITE_ORIGIN` must be the address visitors use: posts from browsers without `Sec-Fetch-Site` are compared with it.
- A request body limit of 1 MB at the proxy is enough.

The image still needs only `dist`, `server.mjs`, and `settings.mjs`.

Ticket 15 (academic feedback form) needs outbound HTTPS from the website container to `script.google.com` and `script.googleusercontent.com`, and no settings. A submission on `beta.usstm.ca` reaches the real script, so mark test ones clearly. A submission can take up to 30 seconds, so the proxy must not give up sooner.

Ticket 11 (Page previews) adds to the release:

- The image needs `dist`, `server.mjs`, `settings.mjs`, and now `listeners.mjs`.
- Website environment: `PREVIEW_PORT=4331`, with `HOST=0.0.0.0` as before. It opens a second listener that only serves `POST /preview`. Do not give the website service a `ports:` entry for it, and no proxy route may point at it: the proxy forwards to `PORT` only.
- Portal environment: `WEBSITE_PREVIEW_URL=http://<website service name>:4331`. `compose.production.yaml` passes it through; set it in the Portal's `production.env`, which means a Portal release.
- The Portal reaches that port over `usstm-edge`. Every container on that network can reach it too. It only renders what is sent to it, with public data, but a network shared by just the Portal and website is stricter if that matters.
- The preview is shown in a frame that inherits the Portal's content security policy. The shared proxy's Portal route must add `https://usstm.ca https://beta.usstm.ca` to `base-uri`, `style-src`, `font-src`, and `img-src`, as `deployment/Caddyfile` now does. Without this, previews show unstyled.
- The website route must pass through `Access-Control-Allow-Origin` on fonts, and must not add `Cross-Origin-Resource-Policy: same-origin` or `same-site`: the preview's frame has no origin.
- `WEBSITE_ORIGIN` is also where previews load their files from, so on beta it must be `https://beta.usstm.ca`.
- After release, check that `curl -X POST https://beta.usstm.ca/preview -H 'Sec-Fetch-Site: same-origin'` answers `404`.

