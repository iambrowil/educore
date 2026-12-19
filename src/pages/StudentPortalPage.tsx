import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  BookOpen,
  Check,
  Lock,
  LogOut,
  Megaphone,
  MessageSquareLock,
  Moon,
  Pencil,
  Pin,
  Send,
  Sun,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';
import { PasswordInput } from '../components/ui/PasswordInput';
import { useSchool } from '../features/school/SchoolContext';
import { formatRoleLabel } from '../features/school/schoolTypes';
import { useTheme } from '../features/theme/ThemeContext';
import { SNAPSHOTS_STORAGE_KEY, type StoredGradeSnapshot } from './GradebookPage';

type StudentTab = 'grades' | 'chat' | 'announcements' | 'account';

function formatShortTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function StudentPortalPage() {
  const {
    settings,
    brandDomain,
    currentUser,
    users,
    announcements,
    privateMessages,
    signOutSchool,
    updateOwnProfile,
    sendPrivateMessage,
    editPrivateMessage,
    deletePrivateMessage,
  } = useSchool();
  const { theme, toggleTheme } = useTheme();

  const [tab, setTab] = useState<StudentTab>('grades');

  // Faculty/Admin recipients available for 1-to-1 private chat inside this school.
  const staffContacts = useMemo(
    () => users.filter((u) => u.isActive && u.role !== 'student' && u.role !== 'applicant'),
    [users],
  );
  const [selectedContactId, setSelectedContactId] = useState<string>(
    staffContacts[0]?.id ?? '',
  );

  useEffect(() => {
    if (!selectedContactId && staffContacts[0]) {
      setSelectedContactId(staffContacts[0].id);
    }
  }, [selectedContactId, staffContacts]);

  // Private message composer & editing
  const [draft, setDraft] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');

  // Account edit form
  const [displayName, setDisplayName] = useState(currentUser?.displayName ?? '');
  const [username, setUsername] = useState(currentUser?.username ?? '');
  const [studentNumber, setStudentNumber] = useState(currentUser?.studentNumber ?? '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [accNotice, setAccNotice] = useState<string | null>(null);
  const [accError, setAccError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (currentUser) {
      setDisplayName(currentUser.displayName);
      setUsername(currentUser.username);
      setStudentNumber(currentUser.studentNumber ?? '');
    }
  }, [currentUser]);

  // Read ONLY grade records matching this student's number or display name.
  const myGrades = useMemo<StoredGradeSnapshot[]>(() => {
    if (!currentUser) return [];
    try {
      const raw = window.localStorage.getItem(SNAPSHOTS_STORAGE_KEY);
      if (!raw) return [];
      const all = JSON.parse(raw) as StoredGradeSnapshot[];
      const myNum = (currentUser.studentNumber ?? '').trim().toLowerCase();
      const myName = currentUser.displayName.trim().toLowerCase();
      return all.filter((s) => {
        const sNum = s.student_number.trim().toLowerCase();
        const sName = s.student_label.trim().toLowerCase();
        if (myNum && sNum === myNum) return true;
        return sName === myName;
      });
    } catch {
      return [];
    }
  }, [currentUser]);

  const sortedAnnouncements = useMemo(
    () =>
      [...announcements].sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        return b.createdAt.localeCompare(a.createdAt);
      }),
    [announcements],
  );

  const threadMessages = useMemo(() => {
    if (!selectedContactId || !currentUser) return [];
    return privateMessages.filter(
      (m) =>
        (m.senderId === currentUser.id && m.recipientId === selectedContactId) ||
        (m.senderId === selectedContactId && m.recipientId === currentUser.id),
    );
  }, [privateMessages, selectedContactId, currentUser]);

  const activeContact = staffContacts.find((c) => c.id === selectedContactId) ?? null;

  if (!currentUser) return null;

  const handleSend = (event: FormEvent) => {
    event.preventDefault();
    if (!selectedContactId || !draft.trim()) return;
    const res = sendPrivateMessage(selectedContactId, draft);
    if (res.ok) setDraft('');
  };

  const handleSaveEdit = (id: string) => {
    const res = editPrivateMessage(id, editText);
    if (res.ok) {
      setEditingId(null);
      setEditText('');
    }
  };

  const handleSaveProfile = async (event: FormEvent) => {
    event.preventDefault();
    setAccError(null);
    setAccNotice(null);
    if (newPassword && newPassword !== confirmPassword) {
      setAccError('New password and confirmation do not match.');
      return;
    }
    setSaving(true);
    const res = await updateOwnProfile({
      displayName,
      username,
      studentNumber,
      currentPassword: newPassword ? currentPassword : undefined,
      newPassword: newPassword || undefined,
    });
    setSaving(false);
    if (!res.ok) {
      setAccError(res.error ?? 'Could not save changes.');
      return;
    }
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setAccNotice('Account details updated.');
  };

  return (
    <div className="flex min-h-dvh w-full flex-col bg-canvas text-ink">
      {/* Institutional Student Header */}
      <header className="sticky top-0 z-30 border-b-[3px] border-navy bg-surface">
        <div className="mx-auto flex w-full max-w-[1080px] items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            {settings.reportFormat.logoDataUrl ? (
              <img
                src={settings.reportFormat.logoDataUrl}
                alt={settings.schoolName}
                className="h-10 w-10 shrink-0 rounded-full border border-line object-cover"
              />
            ) : (
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-navy font-display text-base font-bold text-white">
                {settings.schoolName.charAt(0).toUpperCase()}
              </span>
            )}
            <div className="min-w-0 leading-tight">
              <p className="truncate font-display text-sm font-bold text-ink sm:text-base">
                {settings.schoolName}
              </p>
              <p className="truncate font-mono text-[11px] text-navy">
                {brandDomain}/student
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-line bg-surface text-ink-secondary hover:bg-surface-muted hover:text-ink"
            >
              {theme === 'dark' ? (
                <Sun className="h-[18px] w-[18px]" aria-hidden="true" />
              ) : (
                <Moon className="h-[18px] w-[18px]" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={signOutSchool}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-muted"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1080px] flex-1 space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <div>
          <p className="font-mono text-xs text-ink-muted">
            Student Portal · {settings.activeSchoolYear} · {settings.activePeriod}
          </p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-ink">
            Welcome, {currentUser.displayName}
          </h1>
        </div>

        {/* Navigation Tabs */}
        <div
          className="flex gap-1 overflow-x-auto border-b border-line"
          role="tablist"
          aria-label="Student Portal sections"
        >
          {[
            { id: 'grades', label: 'My Grades', icon: BookOpen },
            { id: 'chat', label: 'Private Chat', icon: MessageSquareLock },
            { id: 'announcements', label: 'Announcements', icon: Megaphone },
            { id: 'account', label: 'Account', icon: UserRound },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(item.id as StudentTab)}
                className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 border-b-2 px-4 text-sm font-medium transition-colors ${
                  active
                    ? 'border-navy text-ink'
                    : 'border-transparent text-ink-muted hover:text-ink'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Tab: My Grades (strictly read-only summary derived from active ECR) */}
        {tab === 'grades' && (() => {
          const graded = myGrades.filter((s) => s.result.final_numeric_grade !== null);
          const avg =
            graded.length > 0
              ? (
                  graded.reduce((sum, s) => sum + (s.result.final_numeric_grade ?? 0), 0) /
                  graded.length
                ).toFixed(1)
              : '—';
          const passedCount = graded.filter((s) => s.result.passed === true).length;

          return (
            <div className="space-y-4">
              {myGrades.length > 0 && (
                <div className="grid grid-cols-3 divide-x divide-line overflow-hidden rounded-lg border border-line bg-surface">
                  <div className="p-4">
                    <p className="text-[11px] font-medium text-ink-muted">Subjects Graded</p>
                    <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-ink">
                      {graded.length}
                    </p>
                  </div>
                  <div className="p-4">
                    <p className="text-[11px] font-medium text-ink-muted">General Average</p>
                    <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-navy">
                      {avg}
                    </p>
                  </div>
                  <div className="p-4">
                    <p className="text-[11px] font-medium text-ink-muted">Passed</p>
                    <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-verified">
                      {passedCount} / {graded.length}
                    </p>
                  </div>
                </div>
              )}

              <section className="overflow-hidden rounded-lg border border-line bg-surface">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-4">
                  <div>
                    <h2 className="text-sm font-semibold text-ink">My Grade Summary</h2>
                    <p className="text-xs text-ink-muted">
                      Read-only summary matched to{' '}
                      <span className="font-mono">
                        {currentUser.studentNumber || currentUser.displayName}
                      </span>
                      .
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs text-ink-muted">
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" /> Summary view only
                  </span>
                </div>

                {myGrades.length === 0 ? (
                  <div className="px-6 py-10 text-center text-sm text-ink-secondary">
                    <p className="font-medium text-ink">No posted grades yet</p>
                    <p className="mt-1 text-xs text-ink-muted">
                      Ask your adviser to ensure your Student No. matches your Account profile.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                      <thead>
                        <tr className="border-b border-line bg-surface-muted/60 text-xs font-medium text-ink-muted">
                          <th className="px-5 py-3">Subject &amp; Setup</th>
                          <th className="px-5 py-3">Grading Breakdown</th>
                          <th className="px-5 py-3">Status</th>
                          <th className="px-5 py-3">Final Grade</th>
                          <th className="px-5 py-3">Remarks</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {myGrades.map((snap) => (
                          <tr key={snap.id}>
                            <td className="px-5 py-3.5 align-top">
                              <p className="font-medium text-ink">{snap.offering_label}</p>
                              <p className="mt-0.5 text-[11px] text-ink-muted">
                                {snap.config_title} (v{snap.config_version})
                              </p>
                            </td>
                            <td className="px-5 py-3.5 align-top text-xs text-ink-secondary">
                              {snap.result.component_details.length > 0 ? (
                                <div className="flex flex-wrap gap-x-3 gap-y-1">
                                  {snap.result.component_details.map((c) => (
                                    <span key={c.component_key} className="font-mono text-[11px] tabular-nums">
                                      {c.label.split(' (')[0]}:{' '}
                                      <strong className="text-ink">
                                        {c.percentage !== null ? `${c.percentage.toFixed(0)}%` : '—'}
                                      </strong>{' '}
                                      <span className="text-ink-muted">({c.weight_percent}%)</span>
                                    </span>
                                  ))}
                                </div>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td className="px-5 py-3.5 align-top text-xs capitalize text-ink-secondary">
                              {snap.result_status}
                            </td>
                            <td className="px-5 py-3.5 align-top font-display text-base font-semibold text-ink tabular-nums">
                              {snap.result.final_numeric_grade ?? '—'}
                            </td>
                            <td className="px-5 py-3.5 align-top text-xs text-ink-secondary">
                              {snap.result.final_descriptor || snap.result.status}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          );
        })()}

        {/* Tab: Private 1-to-1 Chat */}
        {tab === 'chat' && (
          <div className="grid gap-4 overflow-hidden rounded-lg border border-line bg-surface lg:grid-cols-[240px_1fr]">
            <aside className="border-b border-line bg-surface-muted/40 p-3 lg:border-b-0 lg:border-r">
              <p className="flex items-center gap-1.5 px-2 pb-2 text-xs font-medium text-ink-muted">
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                Private Faculty Contacts
              </p>
              {staffContacts.length === 0 ? (
                <p className="px-2 py-4 text-xs text-ink-muted">
                  No faculty or admin contacts registered yet.
                </p>
              ) : (
                <ul className="space-y-1">
                  {staffContacts.map((person) => {
                    const active = person.id === selectedContactId;
                    return (
                      <li key={person.id}>
                        <button
                          type="button"
                          onClick={() => setSelectedContactId(person.id)}
                          className={`flex min-h-[48px] w-full flex-col justify-center rounded-md px-3 py-1.5 text-left transition-colors ${
                            active
                              ? 'bg-navy text-white'
                              : 'text-ink hover:bg-surface-muted'
                          }`}
                        >
                          <span className="truncate text-sm font-medium">
                            {person.displayName}
                          </span>
                          <span
                            className={`truncate text-[11px] ${
                              active ? 'text-white/80' : 'text-ink-muted'
                            }`}
                          >
                            {formatRoleLabel(person.role)}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </aside>

            <section className="flex min-h-[420px] flex-col">
              <div className="border-b border-line px-5 py-3.5">
                <h2 className="text-sm font-semibold text-ink">
                  {activeContact ? activeContact.displayName : 'Select a contact'}
                </h2>
                <p className="text-xs text-ink-muted">
                  Private conversation — visible only to you and this faculty member.
                </p>
              </div>

              <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
                {threadMessages.length === 0 ? (
                  <p className="py-12 text-center text-sm text-ink-muted">
                    No messages yet. Ask a question privately below.
                  </p>
                ) : (
                  threadMessages.map((msg) => {
                    const isMine = msg.senderId === currentUser.id;
                    const isEditing = editingId === msg.id;
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                      >
                        <div className="mb-1 flex items-center gap-2 text-[11px] text-ink-muted">
                          <span>
                            {isMine ? 'You' : msg.senderName} · {formatShortTime(msg.createdAt)}
                            {msg.editedAt ? ' (edited)' : ''}
                          </span>
                          {isMine && !isEditing && (
                            <span className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                aria-label="Edit message"
                                onClick={() => {
                                  setEditingId(msg.id);
                                  setEditText(msg.body);
                                }}
                                className="hover:text-ink"
                              >
                                <Pencil className="h-3 w-3" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                aria-label="Delete message"
                                onClick={() => deletePrivateMessage(msg.id)}
                                className="hover:text-blocked"
                              >
                                <Trash2 className="h-3 w-3" aria-hidden="true" />
                              </button>
                            </span>
                          )}
                        </div>
                        {isEditing ? (
                          <div className="flex w-full max-w-[85%] items-center gap-2 sm:max-w-[70%]">
                            <input
                              type="text"
                              value={editText}
                              onChange={(e) => setEditText(e.target.value)}
                              className="min-h-[38px] flex-1 rounded-md border border-navy bg-surface px-3 text-sm text-ink focus:outline-none"
                            />
                            <button
                              type="button"
                              aria-label="Save edited message"
                              onClick={() => handleSaveEdit(msg.id)}
                              className="inline-flex h-9 w-9 items-center justify-center rounded-md bg-navy text-white"
                            >
                              <Check className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              aria-label="Cancel edit"
                              onClick={() => setEditingId(null)}
                              className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-line text-ink-secondary"
                            >
                              <X className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                        ) : (
                          <div
                            className={`max-w-[85%] rounded-lg px-3.5 py-2.5 text-sm leading-relaxed sm:max-w-[70%] ${
                              isMine
                                ? 'bg-navy text-white'
                                : 'border border-line bg-surface-muted text-ink'
                            }`}
                          >
                            {msg.body}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              <form
                onSubmit={handleSend}
                className="flex items-center gap-2 border-t border-line bg-surface p-3 sm:p-4"
              >
                <label htmlFor="stu-dm" className="sr-only">
                  Private message
                </label>
                <input
                  id="stu-dm"
                  type="text"
                  disabled={!activeContact}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={
                    activeContact
                      ? `Message ${activeContact.displayName} privately…`
                      : 'Select a faculty contact first'
                  }
                  className="min-h-[44px] flex-1 rounded-md border border-line-strong bg-surface px-3.5 text-sm text-ink focus:border-navy focus:outline-none disabled:opacity-50"
                />
                <button
                  type="submit"
                  disabled={!activeContact || !draft.trim()}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md bg-navy px-4 text-sm font-medium text-white hover:bg-navy-hover disabled:opacity-50"
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden sm:inline">Send</span>
                </button>
              </form>
            </section>
          </div>
        )}

        {/* Tab: Announcements (read-only) */}
        {tab === 'announcements' && (
          <section className="space-y-3">
            {sortedAnnouncements.length === 0 ? (
              <div className="rounded-lg border border-line bg-surface px-6 py-10 text-center text-sm text-ink-secondary">
                No school announcements posted yet.
              </div>
            ) : (
              sortedAnnouncements.map((item) => (
                <article
                  key={item.id}
                  className={`rounded-lg border bg-surface p-5 ${
                    item.isPinned ? 'border-navy/40' : 'border-line'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {item.isPinned && (
                      <Pin className="h-3.5 w-3.5 text-navy" aria-hidden="true" />
                    )}
                    <h2 className="text-[15px] font-semibold text-ink">{item.title}</h2>
                  </div>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    {item.authorName} · {formatShortTime(item.createdAt)}
                  </p>
                  <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-ink-secondary">
                    {item.body}
                  </p>
                </article>
              ))
            )}
          </section>
        )}

        {/* Tab: Account */}
        {tab === 'account' && (
          <section className="max-w-xl rounded-lg border border-line bg-surface p-6">
            <h2 className="text-base font-semibold text-ink">My Student Account</h2>
            <p className="mt-1 text-xs text-ink-muted">
              Update your name, Student No., username, or password anytime.
            </p>
            <form onSubmit={handleSaveProfile} className="mt-5 space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="st-name" className="block text-xs font-medium text-ink">
                    Full name
                  </label>
                  <input
                    id="st-name"
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
                  />
                </div>
                <div>
                  <label htmlFor="st-num" className="block text-xs font-medium text-ink">
                    Student No. (optional)
                  </label>
                  <input
                    id="st-num"
                    type="text"
                    value={studentNumber}
                    onChange={(e) => setStudentNumber(e.target.value)}
                    placeholder="e.g. 2026-0001"
                    className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 font-mono text-sm text-ink"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="st-user" className="block text-xs font-medium text-ink">
                  Unique username
                </label>
                <input
                  id="st-user"
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 font-mono text-sm text-ink"
                />
              </div>

              <div className="space-y-3 border-t border-line pt-4">
                <p className="text-xs font-medium text-ink-muted">Change password (optional)</p>
                <PasswordInput
                  aria-label="Current password"
                  autoComplete="current-password"
                  placeholder="Current password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="min-h-[42px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
                />
                <div className="grid gap-3 sm:grid-cols-2">
                  <PasswordInput
                    aria-label="New password"
                    autoComplete="new-password"
                    minLength={6}
                    placeholder="New password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="min-h-[42px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
                  />
                  <PasswordInput
                    aria-label="Confirm new password"
                    autoComplete="new-password"
                    minLength={6}
                    placeholder="Confirm new password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="min-h-[42px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
                  />
                </div>
              </div>

              {accError && (
                <p role="alert" className="text-xs font-medium text-blocked">
                  {accError}
                </p>
              )}
              {accNotice && (
                <p role="status" className="text-xs font-medium text-verified">
                  {accNotice}
                </p>
              )}

              <button
                type="submit"
                disabled={saving}
                className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-navy px-5 text-sm font-medium text-white hover:bg-navy-hover disabled:opacity-60"
              >
                {saving ? 'Saving…' : 'Save changes'}
              </button>
            </form>
          </section>
        )}
      </main>
    </div>
  );
}
