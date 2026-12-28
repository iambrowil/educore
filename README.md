# EduCore

A configurable school management system for Philippine basic education (Kindergarten–Grade 12), designed around centralized student records, school operations, completed-ECR PDF digitization, verified grade consolidation, reports, and secure records management.

- **Official Repository**: https://github.com/iambrowil/educore
- **Initial Rollout**: One school
- **Long-Term Architecture**: Multi-school (multi-tenant) capable with `school_id` isolation

---

## Product Direction & Implementation Status

**Product direction updated: December 28, 2026.** EduCore is a school management system and records platform—not a grade calculator, spreadsheet grading engine, or replacement for teachers’ official ECR workflow.

- Teachers continue using their official ECRs and complete all required grade computations themselves.
- EduCore receives completed ECR PDFs, preserves the originals, extracts existing teacher-entered values, links evidence, and supports human verification.
- Only verified teacher-issued values are consolidated. EduCore must never calculate, recalculate, convert, round, or transmute official grades.
- Student identities and academic/enrollment histories persist across school years, promotion, retention, graduation, and transfer.
- Bulk-paste roster intake is primary; optional PDF roster intake creates a reviewable draft and never enrolls learners automatically.
- School-year exports are supported at school-year closing and during next-school-year preparation. Export, archival, and deletion remain separate operations.

**Repository caution:** Existing application code, database migrations, and historical documentation still contain legacy Excel-template and grade-calculation workflows. Those artifacts must be audited and safely deprecated or adapted; they are not approval to continue those workflows as EduCore’s product direction. Do not delete historical migrations or records simply because the product direction changed.

**Legacy workflow audit:** See [`docs/legacy-workflow-audit-and-transition-plan.md`](docs/legacy-workflow-audit-and-transition-plan.md) for the verified findings, PR #19 blockers, and safe implementation sequence. The audit is documentation only; it does not deactivate routes or authorize database changes.

**Latest product-blueprint work:** The open documentation/product-alignment work is in [PR #22](https://github.com/iambrowil/educore/pull/22). It is not merged. Changes on that branch are reviewable only and have not been deployed. No database migration or production deployment is authorized by these documentation updates.

**Implementation/release status:** This README does not certify current CI, staging database, or hosting health. Re-check the relevant GitHub Actions, Supabase environment, and Render service before any release decision. The previous December 24 status snapshot is superseded and should not be used as a current release checklist.

---

## Product Delivery Sequence

| Phase | Milestone | Scope |
| :--- | :--- | :--- |
| 0 | Foundation | Responsive app shell, architecture, repository and environment conventions |
| 1 | Identity & Tenant Security | Authentication, school memberships, permissions, RLS and audit foundations |
| 2 | Academic & School Structure | School years, periods, grade levels, curricula, sections and teacher assignments |
| 3 | Student Records & Rosters | Persistent student identity, bulk paste, optional PDF intake, review and enrollment history |
| 4 | Completed ECR PDF Digitization | Private source PDFs, extraction, page/row evidence and human review |
| 5 | Verification & Grade Consolidation | Verified teacher-issued values, configurable consolidated templates, approvals and release |
| 6 | Reports & Documents | Student histories, class lists, grading slips, reports and document retrieval |
| 7 | Attendance & QR | Attendance workflows and privacy-preserving QR references |
| 8 | School Portals & Communications | Role-specific workspaces, announcements, schedules and notifications |
| 9 | Export, Retention & Release Readiness | School-year exports, archival, retention review, security and acceptance testing |

This is the approved product sequence, not a claim that each milestone is already implemented. Individual phases require code review, automated checks, permission testing, and owner acceptance before being marked complete.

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
| PDF / OCR Processing | PDF validation, text/layout extraction, OCR and evidence review | Planned product workflow; verify implementation status before release |
| Legacy Excel / Grade Calculation | Existing code and dependencies may remain during transition | Not part of approved product direction; deprecation requires dependency review |
| Database / Auth / Storage | Supabase PostgreSQL, Auth, Storage & RLS (`0001`–`0023`) | Applied to disposable non-production project; production not migrated |
| Testing | Vitest unit/workflow tests + SQL integrity tests | CI verified; non-production SQL checks through `0018` executed |

> **Environment Note**: Google AI Studio runs a managed Node/Vite preview and does not provision Supabase projects natively. Phase 0 runs purely locally with no database lock-in so Phase 1 can connect either an external Supabase project or AI Studio's hosted PostgreSQL option.

---

## Architecture Overview

EduCore is intended as a **school-scoped modular monolith** with clear trust boundaries:

1. **Untrusted Client (Browser & Tablet):** Displays role-appropriate workflows and gathers input. Client-side hiding is never a security boundary.
2. **Trusted School Workflow API:** Verifies identity, school membership, permissions, validates inputs, coordinates roster and PDF workflows, controls approvals/releases, and writes audit events.
3. **PDF & Document Processing:** Preserves original teacher ECR PDFs and optional roster PDFs; extracts candidate data with page/row evidence. Extraction output remains unverified until human review.
4. **Data & Storage:** PostgreSQL with RLS, authentication, private school-scoped source documents, generated reports, export packages, and audit metadata.
5. **Optional External AI Boundary:** Disabled by default for identifiable learner information. Any school opt-in requires privacy review; AI suggestions never approve records or change grades.

### Core Product Rules

- Teachers compute and finalize grades in their official ECR workflow; EduCore only extracts, verifies, and consolidates existing teacher-issued values.
- Never calculate, recalculate, convert, round, or transmute official grades.
- Preserve original source PDFs and link extracted values to source evidence.
- Treat OCR, parsing, and AI output as untrusted drafts until authorized human review.
- Advisers may view and flag/request corrections; they cannot directly revise subject-grade values unless a distinct, explicit permission is later approved. Grade revision remains with the responsible subject teacher or authorized administrator; administrators control approval and release.
- Bulk roster paste is primary; optional PDF roster intake creates an editable draft and requires review before enrollment.
- Preserve student identity and academic/enrollment history across school years and status changes.
- Export does not mean deletion. Archival, retention review, and authorized deletion are separate workflows.
- Enforce tenant isolation, least privilege, and auditable actions in the backend and database.
- Use synthetic learner records in development and tests.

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
    │   ├── policyData.ts           # Policy authority, source evidence & record categories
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
    │   └── templates/              # Legacy Excel-template workflow; pending safe deprecation review
    └── pages/
        ├── OverviewPage.tsx        # Phase 0 workspace overview
        ├── ArchitecturePage.tsx    # Interactive trust-boundary diagram & inspector
        ├── DatabaseStrategyPage.tsx# Filterable 6-domain database blueprint
        ├── PolicyModelPage.tsx     # Policy hierarchy & assessment approach switcher
        ├── RoadmapPage.tsx         # Phase 0–9 tracker & localStorage checklist
        ├── AcademicStructurePage.tsx # Phase 2 live/preview academic structure workspace
        ├── TemplateLabPage.tsx     # Legacy template screen; not the approved completed-ECR PDF workflow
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
├── src/features/                   # Feature modules (auth, academic, PDF records, consolidation, reports)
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

# Run automated unit and workflow tests
npm test

# Type-check with TypeScript
npm run lint

# Build for production
npm run build
```

### Historical Database Notes — Review Before Any Use

The migrations and SQL tests below were created for an earlier grade-calculation/reporting direction. They are retained as historical repository artifacts and are **not** instructions to run migrations or tests against any database. The current product direction requires a separate schema and permission review before any database workflow is authorized.

- `0022_unpublished_academic_data_staff_only.sql` and its associated test concern unpublished assessment/computed-result access from the legacy grading workflow.
- `0012_trusted_academic_record_integrity.sql` and related tests concern the earlier computed-result revision and report-snapshot model.

Do not delete, rewrite, or apply historical migrations simply because the product direction changed. Review dependencies and existing data first, and use only a dedicated non-production environment with explicit authorization for any database test or migration.

## Environment Variables

Copy `.env.example` to `.env` when moving into Phase 1+. Never commit `.env` or real secret keys to GitHub. Before deploying, configure `DEVELOPER_PASSCODE`, `VITE_SUPABASE_URL`, and either `VITE_SUPABASE_PUBLISHABLE_KEY` or `VITE_SUPABASE_ANON_KEY` in Render. Production startup intentionally fails if required server configuration is absent; public first-run passcode claiming is disabled. The production SPA blocks legacy localStorage-backed school accounts until the portal UI has been migrated to Supabase-backed identity.

| Variable | Scope | Needed In | Notes |
| :--- | :--- | :--- | :--- |
| `VITE_SUPABASE_URL` | Client | Phase 1 | Public Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Client | Phase 1 | Public anon key constrained by RLS |
| `SUPABASE_SERVICE_ROLE_KEY` | Server Only | Phase 1 | Never prefix with `VITE_` or expose to browser |
| `API_PORT` / `NODE_ENV` | Server Only | Phase 1 | Express server runtime config |
| `GEMINI_API_KEY` | Server Only | Optional Phase 4 | Optional only after explicit school opt-in and privacy review; not required for core workflows |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Client + Server verification | Production | Public key; server uses it only with a caller's verified JWT |
| `DEVELOPER_PASSCODE` | Server Only | Production | Required server secret; production startup fails if it is missing |

---

## Git & Checkpoint Workflow

Changes are organized into logical, reviewable commits per milestone:

- **Checkpoint 1 (Phase 0)**: `feat(phase-0): establish EduCore foundation shell and architecture blueprint`
- **Recommended branching**: Keep `main` working and verified; use feature branches such as `phase-1/db-and-auth` for upcoming phases.
- **Syncing from AI Studio**: Use the **GitHub** panel in AI Studio to link and push checkpoints to `https://github.com/iambrowil/educore`.
