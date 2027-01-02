# Legacy grading data compatibility

EduCore's grade-calculation engine, score-entry workflow, grading-rules screen, and grade-review/publication workflow are retired from the pilot.

Teachers calculate and finalize grades in their official ECRs. EduCore stores and validates teacher-issued records, preserves historical evidence, supports independent verification, and controls authorized release.

`calculationTypes.ts` remains only because legacy snapshot records still use its TypeScript shapes. It is a compatibility contract for reading historical data—not an executable grading engine. Do not add grade calculation, transmutation, score-entry, or approval logic here.

Legacy database rows and source snapshots are retained. Their presence does not mean the old workflow is active or that an old batch was officially released.
