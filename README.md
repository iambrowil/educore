# EduCore

A configurable, DepEd-aligned school management platform foundation designed for Philippine basic education workflows (Elementary K–6, Junior High School 7–10, and Senior High School 11–12).

- **Official Repository**: https://github.com/iambrowil/educore
- **Initial Rollout**: One school
- **Long-Term Architecture**: Multi-school (multi-tenant) capable with `school_id` isolation

---

## Current Implementation Status (December 24, 2026)

- **Active branch:** `feature/school-operations-workspace`; **open PR:** [#6](https://github.com/iambrowil/educore/pull/6). It has not been merged.
- **Latest verified commit:** `b42571bdabfc49b69c633bbf52e786170667afc0`. GitHub Actions run [#219](https://github.com/iambrowil/educore/actions/runs/51519039123) passed dependency installation, automated tests, TypeScript checks, and the production frontend build.
- **Database:** migrations `0001`–`0023` have been applied to the dedicated disposable non-production Supabase project. The manual workflow [#51517834959](https://github.com/iambrowil/educore/actions/runs/51517834959) passed SQL integrity tests `0015`–`0018`, including synthetic student/guardian report-access checks.
- **Important limitation:** these checks do not constitute a full live multi-account acceptance test. Teacher assignment boundaries, reviewer/principal separation, grade return/resubmission, publication, invitation email delivery, and end-to-end school workflows still need dedicated test accounts and synthetic records.
- **Production application:** the production staff workspace routes for academic structure, announcements, policies, grading configurations, templates, grade review, and teacher gradebook are wired to Supabase-backed identity/data paths. The student portal currently supports read-only access to the learner's own published academic snapshots. This is implementation status, not proof of full school-wide acceptance; invitation delivery and multi-account workflow tests remain outstanding.
- **Preview hosting:** Render preview service is live on commit `fdaffdfcf61016dfd1cf7823b30b8c3ec3a2c6cc`, which is behind the current feature branch. Automatic deploys are disabled, so it does not automatically receive new commits. A previous preview startup attempt failed when `DEVELOPER_PASSCODE` was not configured; a later deploy started the server successfully.
- **Production hosting:** the Render `educore` service tracks `main`. Its latest deploy attempt (`dep-dcm75hcs728c73a70lu0`) failed because `DEVELOPER_PASSCODE` is missing. A read-only environment-key audit also found that the service lacks both `VITE_SUPABASE_PUBLISHABLE_KEY` and the legacy `VITE_SUPABASE_ANON_KEY`; therefore the browser Supabase client would remain unconfigured even after fixing the passcode. Configure the required values as server-side/Render environment settings (public Supabase key is intended for the browser) before a controlled deploy, then verify the service is live.
- **Release gate:** no successful production release of this feature branch has occurred. Review server-only secrets, complete the remaining staff data migration, and perform multi-account acceptance tests before rollout.
- **Release controls:** PR #6 remains unmerged; no production database migration or successful production deployment has occurred. The non-production database workflow is manual-only.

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
| Database / Auth / Storage | Supabase PostgreSQL, Auth, Storage & RLS (`0001`–`0023`) | Applied to disposable non-production project; production not migrated |
| Testing | Vitest unit/workflow tests + SQL integrity tests | CI verified; non-production SQL checks through `0018` executed |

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

### Current Structure (Phase 0 Foundation)

```text
educore/
├── .env.example                    # Documented placeholder env vars (no secrets)
├── index.html                      # App title, meta tags & Google Fonts
├── metadata.json                   # AI Studio app metadata
├── package.json                    # Dependencies & scripts
├── README.md                       # Project documentation & progress tracker
├── tsconfig.json                   # TypeScript configuration
├── vite.config.ts                  # Vite bundler configuration
└── src/
    ├── main.tsx                    # React entry point
    ├── index.css                   # Tailwind v4 design tokens & global base rules
    ├── App.tsx                     # Client-side router wrapping AppShell
    ├── types/
    │   └── blueprint.ts            # Shared TypeScript interfaces for Phase 0 views
    ├── data/
    │   ├── navigation.ts           # Sidebar groups & breadcrumb mappings
    │   ├── architectureData.ts     # Layers, trust zones & main data flow data
    │   ├── databaseData.ts         # 6-domain multi-tenant database strategy
    │   ├── policyData.ts           # 5 policy authority tiers & 4 assessment models
    │   ├── roadmapData.ts          # Phases 0–9, Phase 0 checklist, env vars & accounts
    │   └── modulesData.ts          # Honest empty-state specs for planned modules
    ├── components/
    │   ├── ui/
    │   │   └── PageHeader.tsx      # Reusable page title & action header
    │   └── layout/
    │       ├── AppShell.tsx        # Main responsive shell + persisted sidebar state
    │       ├── Sidebar.tsx         # Collapsible rail (desktop) + drawer (tablet/mobile)
    │       └── TopHeader.tsx       # Breadcrumb header & contextual action link
    ├── features/
    │   ├── auth/                   # Supabase Auth context, schemas & protected routes (Phase 1D)
    │   ├── academic/               # Phase 2 types, Zod schemas, RLS-scoped service & 4 tab components
    │   └── templates/              # Phase 3 Excel Template Lab types, schemas, service & report view
    └── pages/
        ├── OverviewPage.tsx        # Phase 0 workspace overview
        ├── ArchitecturePage.tsx    # Interactive trust-boundary diagram & inspector
        ├── DatabaseStrategyPage.tsx# Filterable 6-domain database blueprint
        ├── PolicyModelPage.tsx     # Policy hierarchy & assessment approach switcher
        ├── RoadmapPage.tsx         # Phase 0–9 tracker & localStorage checklist
        ├── AcademicStructurePage.tsx # Phase 2 live/preview academic structure workspace
        ├── TemplateLabPage.tsx     # Phase 3 Excel Template Lab & private storage uploader
        ├── LoginPage.tsx           # Staff sign-in page (Phase 1D)
        ├── ResetPasswordPage.tsx   # Password recovery page (Phase 1D)
        ├── AccountPage.tsx         # Profile, multi-school switcher & permissions (Phase 1D)
        ├── ModuleFoundationPage.tsx# Planned module specs (zero fake data)
        └── NotFoundPage.tsx        # Graceful fallback route
```

### Planned Future Expansion (Phases 4–9)

```text
educore/
├── server/                         # Express REST API, Supabase JWT authorization & domain services
├── supabase/migrations/            # Numbered, incremental PostgreSQL + RLS migrations (Phase 1+)
├── src/features/                   # Feature modules (auth, academic, templates, gradebook, reports)
└── tests/                          # Vitest unit/integration & Playwright E2E tests (Phase 6 & 9)
```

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
