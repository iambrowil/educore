# Pilot readiness, privacy and disaster recovery

Date: 2026-12-29. Code and documentation assessment only. Hosted Supabase and Render settings were **not inspected**, and no legal advice is given.

## Recommendation: **Not ready for a pilot.** Suitable for internal synthetic-data testing only.

The core PDF workflow is not on a releasable branch, recovery is unproven, and no privacy work (officer, notice, processor agreements) is evidenced in the repository.

## 1. Readiness matrix

| Area | Rating | Evidence |
|---|---|---|
| Sign-in, password reset | Ready after minor fixes | Exists; hosted auth settings unverified |
| Invitations | Ready after minor fixes | Teacher and student endpoints |
| Role changes, suspension, departure | Significant work | No screen |
| School isolation | Ready after minor fixes | Passed locally; hosted untested |
| Enrollment, assignments | Ready after minor fixes | No learner correction screen |
| Roster import | Significant work | PR #31 unreviewed |
| ECR upload, extraction, review | Significant work | PR #19 only |
| Verification, release | Significant work | Self-verification; no release step |
| Consolidation, grading slips | Not implemented | |
| Attendance | Not implemented | |
| Student access | Ready after minor fixes | Official snapshots only; computed-grade model |
| Audit history | Significant work | Partial coverage, no viewer |
| Year management, export | Significant work | No export or archive |
| Support access | Significant work | Developer is a permanent super admin |
| Privacy | Requires policy/legal review | See section 4 |

## 2. Account lifecycle

Working: invitation, login, reset, expiry by Supabase. Guarded in the database: admin appointment (two people), last-admin protection, self-protected-role block (0043). Missing: screens for suspension, departure, role change and recovery; documented first-administrator bootstrap. Suspension takes effect on the next database query; a signed token itself stays valid until expiry. Invitation expiry and reuse were not tested.

## 3. Backup and recovery

Per [Supabase's backup documentation](https://supabase.com/docs/guides/platform/backups): daily backups with 7 days on Pro (14 Team); the page does not promise any for Free and advises your own dumps; point-in-time recovery is a paid add-on; **Storage files are not in database backups**. EduCore's current plan was not checked. If it is Free, there is no dependable backup.

Provisional targets for school management to approve: **RPO 24 h** (re-uploading a day of ECRs is tolerable), **RTO 1 school day**.

| Scenario | Response |
|---|---|
| Accidental deletion | Restore dump into a scratch project, copy back the affected rows |
| Failed migration | Dump before every migration; forward-fix; restore only if needed |
| Database corruption | Restore latest backup, reconcile storage against submission hashes |
| Storage loss | Restore from a separate nightly copy of the buckets (does not exist yet) |
| Compromised admin | Suspend, reset, revoke sessions, review audit log |
| Failed deployment | Roll back in Render; database is separate |
| Wrong release | Needs a revoke/re-release step (does not exist) |
| Leaked keys / ransomware | Rotate service and API keys, then restore |

A restore has never been rehearsed. That is a blocker.

## 4. Privacy (Philippines)

From the [IRR of RA 10173 as amended](https://privacy.gov.ph/wp-content/uploads/2023/06/IRR_RA-10173-as-amended.pdf); the school's Data Protection Officer or a lawyer must confirm how it applies:

- Information about an individual's **education** is sensitive personal information (Sec. 3).
- Every controller and processor designates an accountable officer (Sec. 26).
- Processors need a binding contract (Sec. 44). That would cover whoever runs EduCore, Supabase, Render and any AI provider.
- Notifiable breaches: notify the Commission and affected people within **72 hours** (Secs. 38-40). Also see [NPC Circular 16-03](https://privacy.gov.ph/?p=553).
- Registration of processing systems applies at 1,000 or more individuals' sensitive data, among other triggers (Secs. 46-47).

Open: lawful basis and notices, minors and guardian rights, retention periods (none assumed here), data subject requests, cross-border hosting region, AI provider terms. External AI stays off.

## 5. Incident response

Steps for every incident: detect → contain → preserve evidence (export audit log, do not delete) → revoke access → investigate → **DPO decides on notification (72 h clock)** → recover → review.

| Incident | First containment |
|---|---|
| Unauthorized record access / cross-school exposure | Disable the account or take the service offline |
| Exposed PDF | Delete or rotate the link; signed links expire in 60 s |
| Compromised staff account | Suspend membership, reset password |
| Wrong or unauthorized grade change / release | Freeze edits; compare revision history with the source PDF |
| Lost device | Revoke sessions, reset password |
| Leaked key | Rotate immediately |
| AI exposure | Unset the key and flag; ask the provider for deletion |
| Malicious PDF | Quarantine the object; do not open locally |

## 6. Document processing (PR #19)

Has size and signature checks, SHA-256, private bucket, queue with attempt count. Not tested: corrupt, password-protected or duplicate files, timeouts, worker crash. No malware scanning seen. If the database insert fails after upload, check for an orphaned object. Retry must reuse the stored original.

## 7. Monitoring

Only `/api/health` exists. Dashboard specification: uptime, error rate, failed uploads and extractions, pending-verification age, failed invitations, storage use, last successful backup. Counts and IDs only. Immediate: service down, cross-school denial spike, backup failure. Daily: stuck jobs, pending reviews. Nothing was created or sent.

## 8. Onboarding checklist

Privacy sign-off and DPO → school record → first two administrators → school year, periods, grade levels, sections, subjects → staff accounts → teachers, advisers, reviewers → roster import and approval → template → backup test → staff training. Hardcoded or missing today: school creation, identity, colours, templates.

## 9. Existing records

Inventory → map → draft import → validate → duplicates → human correction → approval → import → reconcile counts → signed sign-off. Keep source files. Never treat OCR or a name match as identity. Start with current-year rosters; bring history later.

## 10. Acceptance test plan (none executed)

| Role | Scenario | Pass evidence |
|---|---|---|
| Admin | Build structure; import roster; fix an ambiguous name; approve | Enrolled count equals source; audit entries |
| Teacher | Upload ECR; fix a planted extraction error; submit; handle a return | Source value matches, history kept |
| Reviewer | Verify and reject; try to edit and release | Edits and release denied |
| Adviser | View consolidation; request correction; try to revise | Denied |
| Release officer | Approve release; view history | Actor and time recorded |
| Student | View own; request another's | Only own visible |

## 11. Accessibility and devices

Not tested. Check keyboard use, labels, contrast and tables on a tablet and a low-end laptop before the pilot.

## 12. Risk register

| Risk | Likelihood | Impact | Evidence | Mitigation | Owner | Blocker |
|---|---|---|---|---|---|---|
| Unrecoverable data loss | Medium | Severe | No verified backup | Paid plan or dumps plus bucket copy; restore drill | Wil | Yes |
| Unapproved processing of learner data | High if onboarded now | Severe | No DPO, notice or contracts evidenced | Privacy sign-off | School + Wil | Yes |
| Auto-deploy of untested change | Medium | High | `render.yaml` | Disable auto-deploy | Wil | Yes |
| Hosted database differs from tested | High | High | 0033, 0043 never applied | Apply and run SQL on preview | Wil | Yes |
| Teacher self-verifies wrong grades | Medium | High | PR #19 code | Independent reviewer | Engineering | Yes |
| External AI turned on | Low | Severe | Server-wide flag | Keep unset | Wil | Yes |
| Staff misuse the old gradebook | High | High | Still in production routes | Hide it | Engineering | Yes |
| No one can offboard staff | High | Medium | No screen | Build role screens | Engineering | Yes |
| No staff training | High | Medium | No material | Guides | Wil | Before go-live |

## 13-14. Fixes and remaining blockers

No code change in this audit. Blockers are the rows marked Yes.
