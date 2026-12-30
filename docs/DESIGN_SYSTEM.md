# NEXORA design system

The current UI is a dark, three-pane workspace: navigation rail + conversation list, message pane, and a conversation-details pane, with auth, search, people and settings routes sharing the same shell. This document records the tokens and rules the CSS in `client/src/styles/index.css` implements; if code and this file disagree, fix one of them in the same change.

## Colour tokens

| Token            | Value     | Use                                           |
| ---------------- | --------- | --------------------------------------------- |
| Background       | `#0B0F1A` | App background (deep navy)                    |
| Text             | `#E8ECF4` | Primary text on dark surfaces                 |
| Primary / indigo | `#6366F1` | Primary actions, active states, focus accents |
| Accent / teal    | `#2DD4BF` | Presence/online, highlights, success accents  |

Rules:

- Indigo is the action colour (buttons, selected conversation, links); teal signals live/positive state (online presence, typing, unread emphasis). Do not swap their meanings.
- Text on `#0B0F1A` uses `#E8ECF4` or a dimmed derivative that still meets WCAG AA contrast for its size; never place body text on indigo/teal fills without checking contrast.
- Surfaces are layered tints of the background (panels slightly lighter than the app background, borders low-opacity light), not pure black/white blocks.
- Error/destructive states use a distinct red treatment, always paired with text — colour alone never carries meaning (unread badges show counts, presence has labels/tooltips, transport mode is written out as polling vs live).

## Typography

- **Geist Sans** (Fontsource, weights 400/500/600/700) for all UI text; **Geist Mono** (400/600) for timestamps, counts, code-like metadata and keyboard hints. Fonts are self-hosted through the bundle — no external font requests.
- Headings are tight and semibold; body text stays at a comfortable reading size with generous line-height in the message pane; metadata (timestamps, member counts) is smaller and dimmed, never below legibility.
- Uppercase eyebrow labels use letter-spacing and small size for section headers (rooms, direct messages, details).

## Layout

- **Desktop:** three panes — left rail + conversation list, centre messages/composer, right details (members, room info, transport/storage status). The centre pane flexes; side panes have bounded widths and scroll independently.
- **Mobile:** single column with route-driven navigation — conversation list at `/app`, conversation view with a back affordance at `/app/rooms/:id` / `/app/dm/:id`. No horizontal scrolling; tap targets stay comfortably large.
- Spacing follows a 4px-based scale; panels use consistent radius and 1px borders; the composer stays pinned to the bottom of the message pane.
- Every data view has explicit loading, empty and error states (skeleton/spinner text, honest empty copy, retryable error notice). Demo/polling status is labelled in the UI, not hidden.

## Components

- **Auth screens** (`/login`, `/register`): centred panel, labelled fields, inline validation errors, demo-account shortcuts shown only as demo affordances.
- **Conversation list:** room/DM rows with name, last-message preview, timestamp, unread badge, online count; search/filter controls above the list.
- **Message list:** grouped author blocks with avatar initials, name, role marker where relevant, timestamp, edited/deleted states rendered honestly (deleted messages show as deleted, without text or attachments), attachment chips with filename/size and download action.
- **Composer:** multiline input, attach button with file-type/size hint, send button; disabled states while sending or when not a member.
- **Search:** query input with debounce, results with highlighted matches and conversation context, click-through to the conversation.
- **People/settings:** user directory with presence and DM entry point; profile editing (display name, bio), role display, transport/storage status, sign-out.

Icons are Lucide (`lucide-react`), always paired with accessible labels on icon-only buttons. Motion (Framer Motion / CSS) is subtle — panel/message entrance, hover lift — and decorative motion is fully disabled under `prefers-reduced-motion`.

## Accessibility rules

- Skip-to-main-content link; `main` landmark focusable; one `h1` per route view.
- Visible `:focus-visible` outline on every interactive element; never remove outlines without a replacement.
- All form fields have real `<label>`s; errors are text associated with the field, not colour-only.
- `prefers-reduced-motion`: animations/transitions/transforms and smooth auto-scroll are disabled.
- Status changes that matter (connection/polling mode, send failures) are conveyed in text, not only by colour or icon.

## What not to claim

Local Lighthouse on the login route (30 Dec 2026, production build served locally) measured Performance 83, Accessibility 100, Best Practices 96, SEO 91; this is a local measurement, not a production guarantee. Current screenshots are `docs/screenshots/nexora-375.png`, `nexora-768.png`, and `nexora-1440.png` locally; older images predate this design and binary screenshots are excluded from the text snapshot push.
