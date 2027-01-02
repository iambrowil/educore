import { PageContainer } from '../components/ui/PageContainer';
import { PageHeader } from '../components/ui/PageHeader';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../features/auth/AuthContext';
import { supabase } from '../lib/supabase';

type AuthorityTier =
  | 'deped_issuance'
  | 'regional_memo'
  | 'division_memo'
  | 'school_policy'
  | 'teacher_interpretation';

interface PolicyRecord {
  id: string;
  school_id: string | null;
  policy_code: string;
  title: string;
  authority_tier: AuthorityTier;
  reference_number: string;
  issuing_body: string;
  effective_date: string | null;
  source_url: string;
  status: 'draft' | 'active' | 'superseded' | 'archived';
  notes: string;
  created_at: string;
}

const TIER_LABELS: Record<AuthorityTier, string> = {
  deped_issuance: 'DepEd issuance',
  regional_memo: 'Regional memorandum',
  division_memo: 'Division memorandum',
  school_policy: 'School policy',
  teacher_interpretation: 'Teacher interpretation',
};

export function ProductionPoliciesPage() {
  const { activeMembership, profile, hasPermission } = useAuth();
  const schoolId = activeMembership?.school_id ?? null;
  const canManage = hasPermission('policies.manage');
  const [items, setItems] = useState<PolicyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [tier, setTier] = useState<AuthorityTier>('school_policy');
  const [reference, setReference] = useState('');
  const [issuer, setIssuer] = useState('');
  const [effectiveDate, setEffectiveDate] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [notes, setNotes] = useState('');

  const load = useCallback(async () => {
    if (!supabase || !schoolId) {
      setItems([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const { data, error: queryError } = await supabase
      .from('grading_policies')
      .select('id, school_id, policy_code, title, authority_tier, reference_number, issuing_body, effective_date, source_url, status, notes, created_at')
      .or(`school_id.is.null,school_id.eq.${schoolId}`)
      .order('created_at', { ascending: false });
    if (queryError) {
      setError('Could not load the policy registry. Confirm Migration 0008 and school membership access.');
      setItems([]);
    } else {
      setError(null);
      setItems((data ?? []) as PolicyRecord[]);
    }
    setLoading(false);
  }, [schoolId]);

  useEffect(() => { void load(); }, [load]);

  const createDraft = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase || !schoolId || !profile || !canManage) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    const { error: insertError } = await supabase.from('grading_policies').insert({
      school_id: schoolId,
      policy_code: code.trim().toUpperCase(),
      title: title.trim(),
      authority_tier: tier,
      reference_number: reference.trim(),
      issuing_body: issuer.trim() || activeMembership?.school.name || 'School',
      effective_date: effectiveDate || null,
      source_url: sourceUrl.trim(),
      status: 'draft',
      notes: notes.trim(),
      created_by: profile.id,
    });
    setSaving(false);
    if (insertError) {
      setError('Could not save the policy draft. Check that the code is unique within this school and that your role has policies.manage.');
      return;
    }
    setCode('');
    setTitle('');
    setReference('');
    setIssuer('');
    setEffectiveDate('');
    setSourceUrl('');
    setNotes('');
    setNotice('Policy draft saved. It is not marked active or treated as an approved grading rule.');
    await load();
  };

  return (
    <PageContainer width="default">
      <PageHeader
        kicker="School operations"
        title="Policy registry"
        description="Find policy references and maintain school-scoped drafts. Saving a record here does not approve a grading configuration."
      />

      {canManage && (
        <form onSubmit={(event) => void createDraft(event)} className="space-y-4 rounded-xl border border-line bg-surface p-4 shadow-sm sm:p-5">
          <h2 className="font-semibold">Add a school policy draft</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-medium">Policy code
              <input required minLength={2} maxLength={60} value={code} onChange={(e) => setCode(e.target.value)} className="form-control mt-1.5 block" placeholder="e.g. SCHOOL-GRADING-2026" />
            </label>
            <label className="text-sm font-medium">Authority tier
              <select value={tier} onChange={(e) => setTier(e.target.value as AuthorityTier)} className="mt-1 block w-full rounded-md border border-line bg-canvas px-3 py-2">
                {Object.entries(TIER_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
          </div>
          <label className="block text-sm font-medium">Title
            <input required minLength={3} maxLength={180} value={title} onChange={(e) => setTitle(e.target.value)} className="mt-1 block w-full rounded-md border border-line bg-canvas px-3 py-2" />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-medium">Reference number
              <input maxLength={120} value={reference} onChange={(e) => setReference(e.target.value)} className="mt-1 block w-full rounded-md border border-line bg-canvas px-3 py-2" />
            </label>
            <label className="text-sm font-medium">Issuing body
              <input maxLength={180} value={issuer} onChange={(e) => setIssuer(e.target.value)} className="mt-1 block w-full rounded-md border border-line bg-canvas px-3 py-2" placeholder={activeMembership?.school.name ?? 'School'} />
            </label>
            <label className="text-sm font-medium">Effective date
              <input type="date" value={effectiveDate} onChange={(e) => setEffectiveDate(e.target.value)} className="mt-1 block w-full rounded-md border border-line bg-canvas px-3 py-2" />
            </label>
            <label className="text-sm font-medium">Source URL
              <input type="url" maxLength={1000} value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} className="mt-1 block w-full rounded-md border border-line bg-canvas px-3 py-2" placeholder="https://" />
            </label>
          </div>
          <label className="block text-sm font-medium">Notes
            <textarea rows={3} maxLength={4000} value={notes} onChange={(e) => setNotes(e.target.value)} className="mt-1 block w-full rounded-md border border-line bg-canvas px-3 py-2" />
          </label>
          <button type="submit" disabled={saving} className="inline-flex min-h-11 items-center justify-center rounded-lg bg-navy px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-navy-hover disabled:cursor-not-allowed disabled:opacity-50">{saving ? 'Saving…' : 'Save policy draft'}</button>
        </form>
      )}

      {error && <p role="alert" className="rounded-lg border border-blocked/30 bg-blocked-soft p-3 text-sm text-blocked">{error}</p>}
      {notice && <p role="status" className="rounded-lg border border-verified/30 bg-verified-soft p-3 text-sm text-verified">{notice}</p>}
      {loading ? <p className="text-sm text-ink-secondary">Loading policy records…</p> : items.length === 0 ? <p className="rounded-lg border border-line p-4 text-sm text-ink-secondary">No policy records are visible yet.</p> : (
        <section className="space-y-3">
          {items.map((item) => (
            <article key={item.id} className="rounded-xl border border-line bg-surface p-4 shadow-sm sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-mono text-xs text-ink-secondary">{item.policy_code} · {item.school_id ? 'School record' : 'Global reference'}</p>
                  <h2 className="mt-1 font-semibold">{item.title}</h2>
                </div>
                <span className="rounded-full border border-line px-2 py-1 text-xs capitalize">{item.status}</span>
              </div>
              <p className="mt-2 text-sm text-ink-secondary">{TIER_LABELS[item.authority_tier]}{item.reference_number ? ` · ${item.reference_number}` : ''}{item.issuing_body ? ` · ${item.issuing_body}` : ''}</p>
              {item.effective_date && <p className="mt-1 text-xs text-ink-secondary">Effective {item.effective_date}</p>}
              {item.notes && <p className="mt-2 whitespace-pre-wrap text-sm">{item.notes}</p>}
              {item.source_url && <a className="mt-2 inline-block text-sm text-navy underline" href={item.source_url} target="_blank" rel="noreferrer">Open source reference</a>}
            </article>
          ))}
        </section>
      )}
    </PageContainer>
  );
}
