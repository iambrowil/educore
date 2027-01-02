import { PageContainer } from '../components/ui/PageContainer';
import { PageHeader } from '../components/ui/PageHeader';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../features/auth/AuthContext';
import { supabase } from '../lib/supabase';

interface Announcement {
  id: string;
  title: string;
  body: string;
  author_name: string;
  is_pinned: boolean;
  created_at: string;
}

export function ProductionAnnouncementsPage() {
  const { activeMembership, profile, hasPermission } = useAuth();
  const schoolId = activeMembership?.school_id ?? null;
  const canPublish = hasPermission('school.manage') || hasPermission('academics.manage');
  const [items, setItems] = useState<Announcement[]>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!supabase || !schoolId) {
      setItems([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const { data, error: queryError } = await supabase
      .from('school_announcements')
      .select('id, title, body, author_name, is_pinned, created_at')
      .eq('school_id', schoolId)
      .order('is_pinned', { ascending: false })
      .order('created_at', { ascending: false });
    if (queryError) {
      setError('Could not load school announcements. Check migration 0011 and membership access.');
      setItems([]);
    } else {
      setError(null);
      setItems((data ?? []) as Announcement[]);
    }
    setLoading(false);
  }, [schoolId]);

  useEffect(() => { void load(); }, [load]);

  const publish = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase || !schoolId || !profile || !canPublish) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    const { error: insertError } = await supabase.from('school_announcements').insert({
      school_id: schoolId,
      author_profile_id: profile.id,
      author_name: profile.display_name,
      title: title.trim(),
      body: body.trim(),
    });
    setSaving(false);
    if (insertError) {
      setError('Announcement could not be published. Verify your school role and required fields.');
      return;
    }
    setTitle('');
    setBody('');
    setNotice('Announcement published to this school.');
    await load();
  };

  return (
    <PageContainer width="reading">
      <PageHeader
        kicker="School operations"
        title="Announcements"
        description="Read school updates and share important notices with your school community."
      />
      {canPublish && (
        <form onSubmit={(event) => void publish(event)} className="space-y-4 rounded-xl border border-line bg-surface p-4 shadow-sm sm:p-5">
          <label className="block text-sm font-medium">Title
            <input required minLength={2} maxLength={160} value={title} onChange={(event) => setTitle(event.target.value)} className="form-control mt-1.5 block" />
          </label>
          <label className="block text-sm font-medium">Message
            <textarea required maxLength={4000} rows={4} value={body} onChange={(event) => setBody(event.target.value)} className="mt-1 block w-full rounded-md border border-line bg-canvas px-3 py-2" />
          </label>
          <button disabled={saving} className="inline-flex min-h-11 items-center justify-center rounded-lg bg-navy px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-navy-hover disabled:cursor-not-allowed disabled:opacity-50">{saving ? 'Publishing…' : 'Publish announcement'}</button>
        </form>
      )}
      {error && <p role="alert" className="rounded-lg border border-blocked/30 bg-blocked-soft p-3 text-sm text-blocked">{error}</p>}
      {notice && <p role="status" className="rounded-lg border border-verified/30 bg-verified-soft p-3 text-sm text-verified">{notice}</p>}
      {loading ? <p className="text-sm text-ink-secondary">Loading announcements…</p> : items.length === 0 ? <p className="rounded-lg border border-line p-4 text-sm text-ink-secondary">No announcements have been published yet.</p> : (
        <section className="space-y-3">
          {items.map((item) => (
            <article key={item.id} className="rounded-xl border border-line bg-surface p-4 shadow-sm sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">{item.title}</h2>
                <time className="text-xs text-ink-secondary" dateTime={item.created_at}>{new Date(item.created_at).toLocaleString()}</time>
              </div>
              <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed">{item.body}</p>
              <p className="mt-3 text-xs text-ink-secondary">Posted by {item.author_name}</p>
            </article>
          ))}
        </section>
      )}
    </PageContainer>
  );
}
