# EduCore

A configurable, DepEd-aligned school management platform foundation designed for Philippine basic education workflows (Elementary K–6, Junior High School 7–10, and Senior High School 11–12).

- **Official Repository**: https://github.com/iambrowil/educore
- **Initial Rollout**: One school
- **Long-Term Architecture**: Multi-school (multi-tenant) capable with `school_id` isolation

---

## Current implementation and release status (2026-12-26)

The canonical engineering status, active ownership, review queue, and release boundaries are maintained in [`.ai/CURRENT_STATE.md`](.ai/CURRENT_STATE.md). This README is the product and setup overview; refresh the canonical state before acting on historical notes.

- **Default branch:** `main` at `e4af3dc513c0dc8381c93798c7d142169d4ee484`.
- **Implementation baseline:** `feature/school-operations-workspace` at `9b729e178b3591e82e96b7a615d88ab414202bac`; PR [#6](https://github.com/iambrowil/educore/pull/6) remains open and unmerged.
- **Open implementation follow-ups:** PRs [#9](https://github.com/iambrowil/educore/pull/9), [#10](https://github.com/iambrowil/educore/pull/10), [#11](https://github.com/iambrowil/educore/pull/11), [#12](https://github.com/iambrowil/educore/pull/12), and [#13](https://github.com/iambrowil/educore/pull/13) all target the school-operations branch. Do not assume their changes are already in the implementation baseline.
- **Application scope on the implementation branch:** Supabase-backed school identity and memberships, academic structure, student/teacher administration, enrollment and teaching assignments, grading configuration, teacher gradebook, submission/review/approval/publication, student read-only academic snapshots, and year-end progression workflows.
- **Database source inventory:** migrations `0001`–`0029` and SQL tests `0001`–`0023` exist in the implementation tree. The non-production workflow contains guarded migration/recovery logic through `0029`.
- **Database application evidence:** PR #6 records migrations `0001`–`0023` applied to the disposable non-production project. The prior AI handoff reports `0024`–`0029` applied there. These are repository/PR reports, not a live database inspection in this review. Verify the actual migration history before applying anything; never infer applied state from filenames.
- **CI evidence refreshed 2026-12-26:** PR #9 push CI passed; PR #10 has no associated workflow run returned for its current head; PR #11, #12, and #13 push CI passed. PR #14 AI Context Check passed; PR #15 EduCore CI passed; PR #16 AI Context Check passed and its Claude-only handoff job was skipped because the tested head branch is `feat/agent-handoff-automation`, not `claude/*`. The CI run for the main school-operations application commit through `b42571b` was reported passing in PR #6.
- **AI collaboration layer:** PR [#14](https://github.com/iambrowil/educore/pull/14) adds root agent instructions and `.ai/` records to the feature branch. PR [#15](https://github.com/iambrowil/educore/pull/15) adds GitHub-mediated PR coordination. PR [#16](https://github.com/iambrowil/educore/pull/16) adds a Claude handoff validation gate. All remain open and unmerged. These workflows do not autonomously invoke Claude or ChatGPT.
- **Deployment/release:** PR #6 documents an older preview deployment, missing production environment configuration, and no successful production release of this feature branch. Those are historical reports; current Render configuration was not inspected here. No production rollout is approved by this README.

**Roadmap caveat:** the in-app roadmap data in `src/data/roadmapData.ts` still marks Phase 0 active and Phases 1–9 planned, while this README and the implementation tree describe substantial later-phase work. That UI mismatch is known and intentionally deferred to a separate code task; do not treat the in-app roadmap as the current engineering status.

## Development Progress

| Phase | Milestone | Status |
| :--- | :--- | :--- |
| **Phase 0** | Architecture & Project Foundation | **Completed** |
| **Phase 1A** | Database Architecture, ERD & RLS Design | **Completed** |
| **Phase 1B** | Identity, RBAC & RLS Migrations (`0001`–`0003`) + Isolation Test | **Completed (SQL ready)** |
| **Phase 1C** | Academic, Enrollment, LRN Isolation & RLS Migrations (`0004`–`0006`) + Test | **Completed (SQL ready)** |
| **Phase 1D** | Supabase Auth Client Wiring & Protected Staff Routes | **Completed (Ready for keys)** |
| **Phase 2** | Academic Structure UI (years, periods, sections, enrollments) | **Completed (Ready for keys / live DB)** |
| **Phase 3** | Excel Template Lab (private `.xlsx` upload & read-only inspection) | **Completed (Inspection live; SQL ready)** |
| **Phase 4** | Template Interpretation (deterministic mapping, confidence & overrides) | **Completed** |
| **Phase 5** | Configuration Approval, Versioning & Policy Registry (`0008`) | **Completed (Sandbox live; SQL ready)** |
| **Phase 6** | Deterministic Calculation Engine (15/15 QA Vitest suite) | **Completed & Verified** |
| **Phase 7** | Dynamic Teacher Gradebook (`0009`–`0010`) | **Completed (Sandbox live; SQL ready)** |
| **Phase 8** | Student Records & Reports (reproducibility, print, CSV/JSON export) | **Completed** |
| **Phase 9** | Production Readiness, Security Checklist & Docs | **Core work implemented; rollout still gated** |

---

## Technology Stack

| Layer | Technology | Status |
| :--- | :--- | :--- |
| UI Framework | React 19 + TypeScript | Active |
| Build Tool | Vite 8 | Active |
| Styling | Tailwind CSS v4 (`Plus Jakarta Sans`, `DM Sans`, `IBM Plex Mono`) | Active |
| Routing | React Router (`react-router-dom`) | Active |
| Auth & Validation | `@supabase/supabase-js` + `zod` (graceful unconfigured mode) | Active (Phase 1D) |
| Icons | Lucide React | Active |
| Backend API | Node.js + Express + Multer (memory-only uploads) | Active (Phase 3) |
| Excel Inspection | ExcelJS (read-only, ZIP central-directory guard, no macro execution) | Active (Phase 3) |
| Database / Auth / Storage | Supabase PostgreSQL, Auth, Storage & RLS (`0001`–`0029`) | Applied to disposable non-production project; production not migrated |
| Testing | Vitest unit/workflow tests + SQL integrity tests (`0001`–`0023`); see canonical state for exact observed runs |

> **Environment Note**: Google AI Studio runs a managed Node/Vite preview and does not provision Supabase projects natively. Phase 0 runs purely locally with no database lock-in so Phase 1 can connect either an external Supabase project or AI Studio's hosted PostgreSQL option.

---

## Architecture Overview

EduCore is planned as a **modular monolith** separated across four trust boundaries:

1. **Untrusted Zone (Browser & Tablet Client)**: React + TypeScript + Vite SPA. Handles layout, navigation, and user input feedback. Hiding buttons is never treated as security.
2. **Trusted Server Zone (Node.js + Express API, Phase 1+)**: Verifies authentication tokens, checks school membership and role permissions, validates input with Zod, inspects `.xlsx` files read-only via ExcelJS, and executes deterministic grading calculations in pure TypeScript.
3. **Data & Storage Zone (Supabase PostgreSQL + RLS + Private Storage, Phase 1+)**: Stores tenant-isolated data scoped by `school_id` and composite foreign keys, manages user sessions, and keeps uploaded `.xlsx` workbooks and official policy PDFs in private storage buckets.
4. **Restricted External Boundary (Optional AI Assist, Phase 4)**: May suggest draft header mappings from blank, anonymized spreadsheet structures only—never receives identifiable student records (RA 10173), never approves rules, and never computes official grades.

### Core Architectural Rules

- Never hardcode academic periods (supports 3-term, 4-quarter, or custom calendars per school year).
- Never hardcode grading formulas or transmutation tables.
- Never execute arbitrary Excel formulas or macros from uploaded `.xlsx` workbooks.
- Never allow AI to independently compute or finalize official student grades.
- Published grading configurations and finalized grades are immutable; changes create new versioned records.
- Use synthetic learner data exclusively during development and testing.

---

## Project File Structure

### Current implementation layout

```text
educore/
├── AGENTS.md                       # Repository-wide coding-agent instructions
├── CLAUDE.md                       # Claude Code entry point
├── .ai/                            # Shared project context, decisions, tasks, findings & handoffs
├── .github/workflows/              # CI, AI context checks, handoff checks & guarded DB validation
├── server/                         # Trusted Express API, auth/permission guards & domain operations
├── src/
│   ├── features/
│   │   ├── auth/                   # Supabase identity and protected routes
│   │   ├── academic/               # School years, sections, enrollments & progression
│   │   ├── grading/                # Grading configuration, calculations & gradebook
│   │   └── ...                     # Other feature-oriented UI modules
│   ├── components/                 # Shared UI and layout components
│   ├── pages/                      # Route-level pages
│   └── data/                       # Static presentation data, including the legacy roadmap tracker
├── supabase/
│   ├── migrations/                 # Ordered PostgreSQL migrations 0001–0029
│   ├── tests/                      # SQL integrity/runtime tests 0001–0023
│   └── README.md                   # Migration inventory and guarded validation instructions
├── tests/                          # Vitest application and domain tests
├── package.json
└── README.md
```

The actual tree at the implementation baseline is authoritative for file presence. This abbreviated map is intended for orientation, not a complete manifest. In particular, the roadmap data file is a legacy UI tracker and is not the authoritative project status.

---
 
## Local Setup & Testing

### Prerequisites
- Node.js (current LTS recommended)
- npm

### Commands

```bash
# Install dependencies
npm install

# Start the development server (port 3000)
npm run dev

# Run deterministic calculation engine QA tests
npm test

# Type-check with TypeScript
npm run lint

# Build for production
npm run build
```

### Database Security Updates
Migration `0022_unpublished_academic_data_staff_only.sql` keeps raw assessment evidence and finalized-but-unpublished computed results staff-only. Students and guardians receive academic records through official immutable report snapshots only. Run SQL test `0015_unpublished_academic_data_staff_only_test.sql` after applying it. This closes the direct Supabase read path for pre-publication grades.


Migration `0012_trusted_academic_record_integrity.sql` adds an atomic `revise_computed_result(...)` RPC, blocks direct client inserts into revision and audit tables, and validates report snapshot actors, school references, checksums, and class-scoped publication permissions. Apply it only after Migrations `0001`–`0011`. Run SQL test `0005_trusted_academic_record_integrity_test.sql` after applying it. Existing test `0004_grading_and_results_rls_test.sql` verifies that client-forged audit events are rejected.

## Environment Variables

Copy `.env.example` to `.env` when moving into Phase 1+. Never commit `.env` or real secret keys to GitHub. Before deploying, configure `DEVELOPER_PASSCODE`, `VITE_SUPABASE_URL`, and either `VITE_SUPABASE_PUBLISHABLE_KEY` or `VITE_SUPABASE_ANON_KEY` in Render. Production startup intentionally fails if required server configuration is absent; public first-run passcode claiming is disabled. The production SPA blocks legacy localStorage-backed school accounts until the portal UI has been migrated to Supabase-backed identity.

| Variable | Scope | Needed In | Notes |
| :--- | :--- | :--- | :--- |
| `VITE_SUPABASE_URL` | Client | Phase 1 | Public Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Client | Phase 1 | Public anon key constrained by RLS |
| `SUPABASE_SERVICE_ROLE_KEY` | Server Only | Phase 1 | Never prefix with `VITE_` or expose to browser |
| `API_PORT` / `NODE_ENV` | Server Only | Phase 1 | Express server runtime config |
| `GEMINI_API_KEY` | Server Only | Optional Phase 4 | Used only for redacted template header mapping |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Client + Server verification | Production | Public key; server uses it only with a caller's verified JWT |
| `DEVELOPER_PASSCODE` | Server Only | Production | Required server secret; production startup fails if it is missing |

---

## Git & Checkpoint Workflow

Changes are organized into logical, reviewable commits per milestone:

- **Checkpoint 1 (Phase 0)**: `feat(phase-0): establish EduCore foundation shell and architecture blueprint`
- **Recommended branching**: Keep `main` working and verified; use feature branches such as `phase-1/db-and-auth` for upcoming phases.
- **Syncing from AI Studio**: Use the **GitHub** panel in AI Studio to link and push checkpoints to `https://github.com/iambrowil/educore`.
