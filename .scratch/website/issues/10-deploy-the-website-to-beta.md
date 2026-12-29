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
