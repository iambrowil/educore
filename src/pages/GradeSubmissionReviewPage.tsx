import { PageContainer } from '../components/ui/PageContainer';
import { useCallback, useEffect, useState } from 'react';
import { PageHeader } from '../components/ui/PageHeader';
import { useAuth } from '../features/auth/AuthContext';
import { supabase } from '../lib/supabase';

interface Submission {
  id: string;
  school_id: string;
  class_offering_id: string;
  config_version_id: string;
  submitted_by: string;
  status: string;
  result_ids: string[];
  submitted_at: string;
}
interface ResultRow {
  id: string;
  student_id: string;
  final_numeric_grade: number | null;
  final_descriptor: string | null;
  result_status: string;
  input_snapshot_json: Record<string, unknown>;
  competency_summary: Record<string, unknown>;
}
interface PublishedSnapshot { id: string; payload_checksum: string; created_at: string; }
interface StudentLabel {
  id: string;
  first_name: string;
  last_name: string;
  student_number: string;
}
interface OfferingLabel {
  id: string;
  section_id: string;
  learning_area_id: string;
  academic_period_id: string;
}

export function GradeSubmissionReviewPage() {
  const { activeMembership, hasPermission, session } = useAuth();
  const schoolId = activeMembership?.school_id ?? null;
  const canReview = hasPermission('results.finalize');
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [results, setResults] = useState<Record<string, ResultRow[]>>({});
  const [students, setStudents] = useState<Record<string, StudentLabel>>({});
  const [offeringLabels, setOfferingLabels] = useState<Record<string, string>>({});
  const [publishedSnapshots, setPublishedSnapshots] = useState<Record<string, PublishedSnapshot>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!supabase || !schoolId || !canReview) {
      setSubmissions([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const { data, error: batchError } = await supabase.from('grade_submission_batches')
      .select('id, school_id, class_offering_id, config_version_id, submitted_by, status, result_ids, submitted_at')
      .eq('school_id', schoolId).in('status', ['submitted', 'approved', 'published'])
      .order('submitted_at', { ascending: true });
    if (batchError) {
      setError('Could not load pending grade submissions. Confirm migration 0013 and review permissions.');
      setLoading(false);
      return;
    }
    const rows = (data ?? []) as Submission[];
    setSubmissions(rows);
    const resultIds = [...new Set(rows.flatMap((row) => row.result_ids ?? []))];
    const offeringIds = [...new Set(rows.map((row) => row.class_offering_id))];
    if (!resultIds.length) {
      setResults({});
      setStudents({});
      setOfferingLabels({});
      setPublishedSnapshots({});
      setLoading(false);
      return;
    }
    const [resultRes, offeringRes] = await Promise.all([
      supabase.from('computed_results')
        .select('id, student_id, final_numeric_grade, final_descriptor, result_status, input_snapshot_json, competency_summary')
        .eq('school_id', schoolId).in('id', resultIds),
      supabase.from('class_offerings')
        .select('id, section_id, learning_area_id, academic_period_id')
        .eq('school_id', schoolId).in('id', offeringIds),
    ]);
    if (resultRes.error || offeringRes.error) {
      setError('Could not load the result details for pending submissions.');
      setLoading(false);
      return;
    }
    const resultRows = (resultRes.data ?? []) as ResultRow[];
    const studentIds = [...new Set(resultRows.map((row) => row.student_id))];
    const offeringRows = (offeringRes.data ?? []) as OfferingLabel[];
    const [studentRes, sectionRes, subjectRes, periodRes] = await Promise.all([
      studentIds.length ? supabase.from('student_profiles').select('id, first_name, last_name, student_number').eq('school_id', schoolId).in('id', studentIds) : Promise.resolve({ data: [], error: null }),
      supabase.from('sections').select('id, name').eq('school_id', schoolId),
      supabase.from('learning_areas').select('id, title').eq('school_id', schoolId),
      supabase.from('academic_periods').select('id, label').eq('school_id', schoolId),
    ]);
    if (studentRes.error || sectionRes.error || subjectRes.error || periodRes.error) {
      setError('Could not load learner or class labels for review.');
      setLoading(false);
      return;
    }
    const studentMap: Record<string, StudentLabel> = {};
    for (const student of studentRes.data ?? []) studentMap[student.id] = student as StudentLabel;
    const sectionMap = Object.fromEntries((sectionRes.data ?? []).map((row) => [row.id, row.name]));
    const subjectMap = Object.fromEntries((subjectRes.data ?? []).map((row) => [row.id, row.title]));
    const periodMap = Object.fromEntries((periodRes.data ?? []).map((row) => [row.id, row.label]));
    const labelMap: Record<string, string> = {};
    for (const offering of offeringRows) {
      labelMap[offering.id] = [
        sectionMap[offering.section_id] ?? 'Section',
        subjectMap[offering.learning_area_id] ?? 'Subject',
        periodMap[offering.academic_period_id] ?? 'Period',
      ].join(' · ');
    }
    const publishedOfferingIds = rows.filter((row) => row.status === 'published').map((row) => row.class_offering_id);
    const snapshotMap: Record<string, PublishedSnapshot> = {};
    if (publishedOfferingIds.length > 0) {
      const snapshotRes = await supabase.from('report_snapshots')
        .select('id, payload_json, payload_checksum, created_at')
        .eq('school_id', schoolId)
        .eq('report_type', 'class_record')
        .eq('is_official', true)
        .in('class_offering_id', [...new Set(publishedOfferingIds)]);
      if (snapshotRes.error) {
        setError('Could not load published report snapshot references.');
        setLoading(false);
        return;
      }
      for (const batch of rows.filter((row) => row.status === 'published')) {
        const match = (snapshotRes.data ?? []).find((snapshot) =>
          (snapshot.payload_json as Record<string, unknown>)?.submission_batch_id === batch.id
        );
        if (match) snapshotMap[batch.id] = {
          id: match.id,
          payload_checksum: match.payload_checksum,
          created_at: match.created_at,
        };
      }
    }
    const resultMap: Record<string, ResultRow[]> = {};
    for (const batch of rows) resultMap[batch.id] = resultRows.filter((result) => batch.result_ids.includes(result.id));
    setResults(resultMap);
    setStudents(studentMap);
    setOfferingLabels(labelMap);
    setPublishedSnapshots(snapshotMap);
    setLoading(false);
  }, [schoolId, canReview]);

  useEffect(() => { void load(); }, [load]);

  const decide = async (batch: Submission, decision: 'returned' | 'approved') => {
    if (!supabase || !session?.user.id) return;
    const note = (notes[batch.id] ?? '').trim();
    if (decision === 'returned' && note.length < 5) {
      setError('A return note of at least five characters is required so the teacher knows what to correct.');
      return;
    }
    if (batch.submitted_by === session.user.id) {
      setError('You cannot review a submission that you submitted yourself.');
      return;
    }
    setBusyId(batch.id);
    setError(null);
    setNotice(null);
    const { error: reviewError } = await supabase.rpc('review_grade_submission', {
      p_batch_id: batch.id,
      p_decision: decision,
      p_note: note,
    });
    setBusyId(null);
    if (reviewError) {
      setError(reviewError.message.includes('own submission')
        ? 'A different authorized administrator must review this submission.'
        : 'The review action was not completed. Refresh the queue and verify your review permission.');
      return;
    }
    setNotice(decision === 'approved'
      ? 'Submission approved. Its calculated results are now finalized and locked.'
      : 'Submission returned to the teacher with your correction note.');
    await load();
  };

  const publish = async (batch: Submission) => {
    if (!supabase) return;
    setBusyId(batch.id);
    setError(null);
    setNotice(null);
    const { data: snapshotId, error: publishError } = await supabase.rpc('publish_grade_submission', {
      p_batch_id: batch.id,
    });
    setBusyId(null);
    if (publishError || !snapshotId) {
      setError('Official report publication was not completed. Confirm the batch is approved and the report snapshot migration is applied.');
      return;
    }
    setNotice('Official class record and learner progress snapshots published. Class-record snapshot: ' + snapshotId);
    await load();
  };

  if (!canReview) {
    return <div className="rounded-lg border border-line bg-surface p-5 text-sm text-ink-secondary">This workspace requires the <code>results.finalize</code> permission.</div>;
  }

  return (
    <PageContainer>
      <PageHeader kicker="Academic Administration" title="Grade Review & Publication" description="Review teacher-submitted class records, return corrections, approve results, and publish immutable official report snapshots." />
      {error && <div role="alert" className="rounded-lg border border-line px-4 py-3 text-sm text-blocked">{error}</div>}
      {notice && <div role="status" className="rounded-lg border border-line px-4 py-3 text-sm text-verified">{notice}</div>}
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-ink-secondary">{submissions.length} submission(s) in review, publication, or history</p>
        <button type="button" onClick={() => void load()} disabled={loading} className="min-h-[40px] rounded-md border border-line-strong px-3 text-sm font-medium text-ink disabled:opacity-60">{loading ? 'Refreshing…' : 'Refresh queue'}</button>
      </div>
      {loading && <p className="text-sm text-ink-muted">Loading submissions…</p>}
      {!loading && submissions.length === 0 && <section className="rounded-lg border border-line bg-surface p-6 text-sm text-ink-secondary">There are no grade submissions to review or publication history yet.</section>}
      {submissions.map((batch) => (
        <section key={batch.id} className="space-y-4 rounded-lg border border-line bg-surface p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-semibold text-ink">{offeringLabels[batch.class_offering_id] ?? 'Class offering'}</h2>
              <p className="mt-1 text-xs text-ink-muted">Submitted {new Date(batch.submitted_at).toLocaleString()} · {results[batch.id]?.length ?? 0} learner result(s)</p>
              <p className="mt-1 break-all font-mono text-[10px] text-ink-muted">Submission {batch.id}</p>
            </div>
            <span className="rounded-full border border-line px-3 py-1 text-xs font-medium text-ink-secondary">{batch.status === 'published' ? 'Published' : batch.status === 'approved' ? 'Approved · ready to publish' : 'Awaiting review'}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead><tr className="border-b border-line text-xs text-ink-muted"><th className="py-2 pr-3">Learner</th><th className="py-2 pr-3">Final grade</th><th className="py-2">Descriptor</th></tr></thead>
              <tbody>
                {(results[batch.id] ?? []).map((result) => {
                  const student = students[result.student_id];
                  return <tr key={result.id} className="border-b border-line">
                    <td className="py-2 pr-3"><div className="font-medium text-ink">{student ? student.last_name + ', ' + student.first_name : 'Learner'}</div><div className="font-mono text-xs text-ink-muted">{student?.student_number ?? ''}</div></td>
                    <td className="py-2 pr-3 tabular-nums">{result.final_numeric_grade ?? '—'}</td>
                    <td className="py-2">
                      <div>{result.final_descriptor ?? '—'}</div>
                      <details className="mt-1">
                        <summary className="cursor-pointer text-xs text-ink-muted">Inspect calculation evidence</summary>
                        <pre className="mt-2 max-h-64 overflow-auto rounded-md bg-surface-muted p-3 text-[10px] text-ink-secondary">{JSON.stringify({ components: result.competency_summary, snapshot: result.input_snapshot_json }, null, 2)}</pre>
                      </details>
                    </td>
                  </tr>;
                })}
              </tbody>
            </table>
          </div>
          {batch.status === 'published' ? (
            <div className="rounded-md border border-line bg-surface-muted p-3 text-xs text-ink-secondary">
              <p className="font-medium text-ink">Immutable official report published</p>
              {publishedSnapshots[batch.id] ? (
                <>
                  <p className="mt-1 break-all font-mono">Snapshot ID: {publishedSnapshots[batch.id].id}</p>
                  <p className="mt-1 break-all font-mono">SHA-256: {publishedSnapshots[batch.id].payload_checksum}</p>
                  <p className="mt-1">Published {new Date(publishedSnapshots[batch.id].created_at).toLocaleString()}</p>
                </>
              ) : <p className="mt-1">The batch is published; its immutable snapshot reference could not be loaded.</p>}
            </div>
          ) : batch.status === 'submitted' ? (
            <>
              <label className="block text-xs font-medium text-ink">Review note (required when returning)
                <textarea value={notes[batch.id] ?? ''} onChange={(event) => setNotes((current) => ({ ...current, [batch.id]: event.target.value }))} maxLength={1000} rows={2} className="mt-1 w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm font-normal" placeholder="Explain corrections needed, or leave blank to approve." />
              </label>
              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" onClick={() => void decide(batch, 'returned')} disabled={busyId === batch.id} className="min-h-[42px] rounded-md border border-line-strong px-4 text-sm font-medium text-ink disabled:opacity-60">{busyId === batch.id ? 'Processing…' : 'Return for correction'}</button>
                <button type="button" onClick={() => void decide(batch, 'approved')} disabled={busyId === batch.id} className="min-h-[42px] rounded-md bg-navy px-4 text-sm font-medium text-white disabled:opacity-60">{busyId === batch.id ? 'Processing…' : 'Approve & finalize'}</button>
              </div>
            </>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-surface-muted p-3">
              <p className="text-sm text-ink-secondary">All learner results are finalized. Publish the immutable class record and individual learner progress snapshots.</p>
              <button type="button" onClick={() => void publish(batch)} disabled={busyId === batch.id} className="min-h-[42px] rounded-md bg-navy px-4 text-sm font-medium text-white disabled:opacity-60">{busyId === batch.id ? 'Publishing…' : 'Publish official reports'}</button>
            </div>
          )}
        </section>
      ))}
    </PageContainer>
  );
}
