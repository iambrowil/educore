# WP2 last-administrator concurrency verification

**Environment:** user-confirmed disposable synthetic-only Supabase project `educore-preview`  
**Migration sequence:** 0030 → 0031 → 0032  
**Date:** 2026-12-28

## Scenario

Created a synthetic school (`WP2RACE`) with exactly two active school-admin assignments. Both were issued through the two-person appointment RPC workflow using separate synthetic platform operators.

Two independent SQL requests were then started concurrently. Each attempted to deactivate a different school-admin assignment in the same school.

## Expected invariant

The school must never commit with zero active school administrators. The school-row lock serializes the two removal checks. The first request may remove one administrator; the second must re-evaluate the committed state and reject removal of the remaining administrator.

## Observed result

- Concurrent removal of Admin A: **committed successfully**.
- Concurrent removal of Admin B: **rejected** with SQLSTATE `23514`, message `Cannot remove the last active school administrator.`
- Follow-up query: exactly **one active** school-admin assignment remained.

This is a real two-request concurrency exercise against the non-production database, not a sequential approximation.

## Test-fixture cleanup note

The synthetic school and its appointment event records remain in `educore-preview`. The appointment event ledger is intentionally append-only, and the last-admin guard prevents deleting the final active administrator. The cleanup transaction was rolled back rather than disabling integrity protections. The remaining records use only synthetic `example.invalid` identities and the clearly labelled `WP2RACE` school code. Do not treat them as real school or learner data.

## Related automated checks

- `supabase/tests/0025_school_admin_appointment_lifecycle_test.sql`: appointment, self-approval denial, sequential last-admin protection, identity immutability, and appointment RPC grants.
- `supabase/tests/0026_rls_event_trigger_execution_test.sql`: verifies API roles cannot directly execute the RLS DDL event-trigger function while the PostgreSQL event trigger still enables RLS on newly created public tables.

## Remaining security review

Supabase's security advisor still reports authenticated EXECUTE on 11 SECURITY DEFINER RPCs. The appointment RPCs are intentionally reachable by authenticated users and enforce `auth.uid()`, school-scoped permission checks, two-person separation, and state validation. Their direct anonymous grants are absent. Other legacy RPCs require individual authorization review; do not blanket-revoke authenticated EXECUTE because some are intended application operations.

The leaked-password protection warning is an Auth project setting and remains outstanding. No Auth configuration was changed as part of this test.
