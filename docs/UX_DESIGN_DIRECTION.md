# EduCore interface design direction

## Product experience

EduCore should feel like a calm, dependable school office workspace: clear enough for a first-time user, efficient for daily staff work, and usable on phones, tablets, laptops, and large monitors.

### Design principles

- **Clarity before decoration:** use plain labels, familiar school language, meaningful page titles, and one obvious primary action per screen.
- **All-ages usability:** readable text, strong contrast, generous spacing, visible labels, clear confirmation/error messages, and controls that do not depend on hover.
- **Responsive by default:** mobile-first layouts, content that can shrink without clipping, horizontally scrollable data tables when necessary, and touch targets around 44px or larger.
- **Consistent interaction:** preserve navigation state where useful, provide clear active/disabled/loading states, support keyboard focus, and avoid surprising destructive actions.
- **Accessible motion:** respect reduced-motion preferences and never use animation as the only way to communicate status.
- **Trustworthy records:** show review and verification states explicitly; never use brand colors to impersonate success, warning, failure, or verification.
- **Role-aware, not role-confusing:** show only actions a user is permitted to perform, but enforce every permission on the server/database as well.

## Visual direction

- Platform workspace: cool neutral canvas, white/dark surfaces, restrained navy primary accent, teal as a secondary highlight.
- School public identity: configurable school brand, while platform controls and semantic status colors remain consistent.
- Use cards for summaries and action groups, tables for dense records, and step-based progress for multi-stage workflows.
- Prefer compact navigation with clear labels, generous content spacing, and responsive collapse on smaller screens.
- Dark mode must retain contrast and must not simply invert brand colors.

## School brand palette feature

The intended Owner feature is exactly two school-selected colors:
1. **Primary** — main school identity color.
2. **Secondary** — supporting school identity color.

The Owner should be able to choose each with a color picker and editable HEX value, preview a realistic sample of the school landing page and printable report, and save or reset the palette. Validate HEX values and calculate accessible foreground colors. Keep status colors (verified, needs review, blocked/error) independent from school branding.

Apply the palette to school-facing identity surfaces and generated school documents; keep dense administrative data surfaces mostly neutral for readability.

### Security and persistence gate

Do not ship this as a client-only or localStorage-backed Owner setting. The current legacy SchoolContext stores school settings in browser localStorage, and its role model does not establish the approved single-Owner governance model. The current production staff workspace uses a separate Supabase-authenticated path. Therefore the palette editor must wait until the Owner identity, server-side authorization, per-school persistence, and append-only audit event are implemented and tested together. Hiding a control in the UI is not an authorization boundary.

## Core workflow language

Use the same clear stages throughout ECR and grade-record experiences:

**Submit → Review → Verify → Consolidate → Authorize release**

Teachers remain responsible for grade computation in their official ECRs. EduCore organizes, reviews, verifies, consolidates, and releases already-calculated records. Do not reintroduce grade computation, transmutation, or spreadsheet template mapping into the interface.
