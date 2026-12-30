# NEXORA documentation

Start with the root [README](../README.md) for setup, scripts and the honest deployment status (Vercel = ~2s polling, persistence needs `MONGODB_URI` + `JWT_SECRET`, Socket.io needs a persistent host).

| Document                             | Covers                                                                     |
| ------------------------------------ | -------------------------------------------------------------------------- |
| [ARCHITECTURE.md](ARCHITECTURE.md)   | Layers, transports (Socket.io vs polling), auth flow, scaling limits       |
| [API.md](API.md)                     | REST endpoints, request/response shapes, errors, Socket.io events          |
| [DATABASE.md](DATABASE.md)           | Collections, fields, indexes, unread model, attachment storage, demo store |
| [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) | Colour tokens, Geist typography, three-pane layout, accessibility rules    |
| [SECURITY.md](SECURITY.md)           | Security model: cookies/JWT, roles, rate limits, headers, known limits     |
| [DEPLOYMENT.md](DEPLOYMENT.md)       | Vercel polling deployment, persistent Socket.io deployment, smoke tests    |
| [TESTING.md](TESTING.md)             | Server tests, Playwright E2E, lint/format, CI workflow                     |
| [../SECURITY.md](../SECURITY.md)     | How to report a vulnerability                                              |
| [../CHANGELOG.md](../CHANGELOG.md)   | Release/change history                                                     |

Note: current 375/768/1440 px screenshots are `docs/screenshots/nexora-375.png`, `nexora-768.png`, and `nexora-1440.png` locally; older `desktop-*`/`mobile-*` images predate the redesign. Binary screenshots are excluded from the text snapshot push.
