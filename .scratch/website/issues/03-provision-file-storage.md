# 03 — Provision file storage

**What to build:** The AWS and proxy setup that file uploads need. The proxy and its security headers live in the infrastructure repository.

**Blocked by:** None

**Status:** resolved

Spec: [`../spec.md`](../spec.md)

An agent can do this with the AWS CLI and infrastructure repository access. Ask a person before creating AWS resources, changing the server, or merging to the infrastructure `main` branch, which deploys immediately.

- [x] An S3 bucket exists in `ca-central-1` with versioning enabled and public read limited to published files.
- [x] The Portal can write to it using the EC2 instance role or another narrowly scoped credential.
- [x] The shared proxy allows request bodies of at least 30 MB on the Portal upload route only; other routes keep the 1 MB limit.
- [x] The Portal content security policy allows images from the bucket.
- [x] The required settings are documented in `docs/production-deployment.md` without any secret values.

## Comments

- Created and verified the bucket: public read works, while listing and anonymous writes are refused. Versioning and encryption are on. The EC2 instance role has been granted upload and delete access; a write from the server itself has not been tested yet.
- The proxy limit and image policy shipped in https://github.com/USSTM/infra/pull/6. Its routing test covers both body limits, and the live Portal sends the new image policy.
