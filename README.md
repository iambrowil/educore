# EduCore

A configurable, DepEd-aligned school management platform foundation designed for Philippine basic education workflows (Elementary K–6, Junior High School 7–10, and Senior High School 11–12).

- **Official Repository**: https://github.com/iambrowil/educore
- **Initial Rollout**: One school
- **Long-Term Architecture**: Multi-school (multi-tenant) capable with `school_id` isolation

---

## Development Progress

| Phase | Milestone | Status |
| :--- | :--- | :--- |
| **Phase 0** | Architecture & Project Foundation | **Completed** |
| **Phase 1A** | Database Architecture, ERD & RLS Design | **Completed** |
| **Phase 1B** | Identity, RBAC & RLS Migrations (`0001`–`0003`) + Isolation Test | **Completed (SQL ready)** |
| **Phase 1C** | Academic, Enrollment, LRN Isolation & RLS Migrations (`0004`–`0006`) + Test | **Completed (SQL ready)** |
| **Phase 1D** | Supabase Auth Client Wiring & Protected Staff Routes | **Completed (Ready for keys)** |
| Phase 2 | Academic Structure UI (years, periods, sections, enrollments) | Planned |
| Phase 3 | Excel Template Lab (private `.xlsx` upload & read-only inspection) | Planned |
| Phase 4 | Template Interpretation (mapping, confidence & manual overrides) | Planned |
| Phase 5 | Configuration Approval, Versioning & Policy Registry | Planned |
| Phase 6 | Deterministic Calculation Engine (unit-tested) | Planned |
| Phase 7 | Dynamic Teacher Gradebook | Planned |
| Phase 8 | Student Records & Reports | Planned |
| Phase 9 | Production Readiness, Security Review & Deployment | Planned |

---

## Current Technologies (Phase 0–1D)

| Layer | Technology | Status |
| :--- | :--- | :--- |
| UI Framework | React 19 + TypeScript | Active |
| Build Tool | Vite 8 | Active |
| Styling | Tailwind CSS v4 (`Plus Jakarta Sans`, `DM Sans`, `IBM Plex Mono`) | Active |
| Routing | React Router (`react-router-dom`) | Active |
| Auth & Validation | `@supabase/supabase-js` + `zod` (graceful unconfigured mode) | Active (Phase 1D) |
| Icons | Lucide React | Active |
| Backend API | Node.js + Express + Zod | Planned (Phase 2+) |
| Excel Inspection | ExcelJS (read-only, no macro execution) | Planned (Phase 3–4) |
| Database / Auth / Storage | Supabase PostgreSQL, Auth, Storage & RLS *(or hosted PostgreSQL alternative)* | Planned (Phase 1+) |
| Testing | Vitest + Playwright | Planned (Phase 6 & 9) |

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
    └── pages/
        ├── OverviewPage.tsx        # Phase 0 workspace overview
        ├── ArchitecturePage.tsx    # Interactive trust-boundary diagram & inspector
        ├── DatabaseStrategyPage.tsx# Filterable 6-domain database blueprint
        ├── PolicyModelPage.tsx     # Policy hierarchy & assessment approach switcher
        ├── RoadmapPage.tsx         # Phase 0–9 tracker & localStorage checklist
        ├── ModuleFoundationPage.tsx# Planned module specs (zero fake data)
        └── NotFoundPage.tsx        # Graceful fallback route
```

### Planned Future Expansion (Phases 1–9)

```text
educore/
├── server/                         # Express REST API, middleware & domain services (Phase 1+)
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

# Type-check with TypeScript
npm run lint

# Build for production
npm run build
```

### Environment Variables

Copy `.env.example` to `.env` when moving into Phase 1+. Never commit `.env` or real secret keys to GitHub.

| Variable | Scope | Needed In | Notes |
| :--- | :--- | :--- | :--- |
| `VITE_SUPABASE_URL` | Client | Phase 1 | Public Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Client | Phase 1 | Public anon key constrained by RLS |
| `SUPABASE_SERVICE_ROLE_KEY` | Server Only | Phase 1 | Never prefix with `VITE_` or expose to browser |
| `API_PORT` / `NODE_ENV` | Server Only | Phase 1 | Express server runtime config |
| `GEMINI_API_KEY` | Server Only | Optional Phase 4 | Used only for redacted template header mapping |

---

## Git & Checkpoint Workflow

Changes are organized into logical, reviewable commits per milestone:

- **Checkpoint 1 (Phase 0)**: `feat(phase-0): establish EduCore foundation shell and architecture blueprint`
- **Recommended branching**: Keep `main` working and verified; use feature branches such as `phase-1/db-and-auth` for upcoming phases.
- **Syncing from AI Studio**: Use the **GitHub** panel in AI Studio to link and push checkpoints to `https://github.com/iambrowil/educore`.
