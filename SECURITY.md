# Security policy

## Reporting a vulnerability

Please report suspected vulnerabilities privately to the maintainer, Zain Ul Abidin, through the contact route on the portfolio site:

https://zain-studio-omega.vercel.app

Include the affected deployment/URL, steps to reproduce, and the impact you observed. Please do not open a public issue with exploit details, and do not test against deployments or data that are not yours — run the app locally (demo-memory mode needs no secrets) for proof-of-concept work.

## Supported versions

NEXORA is a portfolio/demo-stage project without tagged releases. Security fixes land on the latest `main`; there are no backported release branches.

## Deployment notes for operators

- Production persistence requires `MONGODB_URI` **and** `JWT_SECRET` in the host environment; without them the app is a resetting public demo.
- Never enable `SEED_DEMO_USERS` on a real deployment — demo credentials are public in the source.
- The hosted Vercel shape uses ~2s REST polling, not Socket.io push; persistent Socket.io needs an always-on Node host with TLS.

The full security model and its known limits are documented in [docs/SECURITY.md](docs/SECURITY.md).
