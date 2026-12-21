import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  Building2,
  Database,
  Download,
  Pencil,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { PasswordInput } from '../ui/PasswordInput';
import {
  ECR_TEMPLATES_STORAGE_KEY,
  loadAllEcrTemplates,
} from '../../features/school/ecrTemplateStorage';
import { useSchool } from '../../features/school/SchoolContext';
import { formatRoleLabel, type SchoolRole, type SchoolUserAccount } from '../../features/school/schoolTypes';
import { SNAPSHOTS_STORAGE_KEY, type StoredGradeSnapshot } from '../../pages/GradebookPage';

const ROLE_OPTIONS: Array<{ value: SchoolRole; label: string }> = [
  { value: 'admin', label: 'School Admin' },
  { value: 'principal', label: 'Principal' },
  { value: 'coordinator', label: 'Academic Coordinator' },
  { value: 'adviser', label: 'Class Adviser' },
  { value: 'teacher', label: 'Teacher' },
  { value: 'staff', label: 'Staff' },
  { value: 'student', label: 'Student' },
  { value: 'applicant', label: 'Applicant' },
];

const BACKUP_KEYS = [
  'educore_portal_schools_v2',
  'educore_portal_active_slug_v2',
  'educore_portal_users_v2',
  'educore_portal_announcements_v2',
  'educore_portal_chat_v2',
  'educore_portal_private_chat_v2',
  ECR_TEMPLATES_STORAGE_KEY,
  SNAPSHOTS_STORAGE_KEY,
];

interface MasterControlTabProps {
  onFeedback: (msg: string) => void;
  onError: (msg: string) => void;
}

export function MasterControlTab({ onFeedback, onError }: MasterControlTabProps) {
  const {
    schools,
    activeSchool,
    currentUser,
    masterUsers,
    masterAnnouncements,
    masterChatMessages,
    masterPrivateMessages,
    selectSchool,
    masterUpdateUser,
    masterDeleteUser,
    masterDeleteSchool,
    masterDeleteAnnouncement,
    masterDeleteChatMessage,
    masterDeletePrivateMessage,
    masterReloadFromStorage,
  } = useSchool();

  const restoreInputRef = useRef<HTMLInputElement | null>(null);
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{
    displayName: string;
    username: string;
    role: SchoolRole;
    studentNumber: string;
    newPassword: string;
  }>({ displayName: '', username: '', role: 'teacher', studentNumber: '', newPassword: '' });
  const [snapshotsVersion, setSnapshotsVersion] = useState(0);

  const gradeSnapshots = useMemo<StoredGradeSnapshot[]>(() => {
    try {
      const raw = window.localStorage.getItem(SNAPSHOTS_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as StoredGradeSnapshot[]) : [];
    } catch {
      return [];
    }
  }, [snapshotsVersion]);

  const ecrTemplatesCount = useMemo(() => loadAllEcrTemplates().length, [snapshotsVersion]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return masterUsers;
    return masterUsers.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        u.schoolSlug.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q),
    );
  }, [masterUsers, searchQuery]);

  const startEditUser = (u: SchoolUserAccount) => {
    setEditingUserId(u.id);
    setEditDraft({
      displayName: u.displayName,
      username: u.username,
      role: u.role,
      studentNumber: u.studentNumber ?? '',
      newPassword: '',
    });
  };

  const handleSaveUserEdit = async (userId: string) => {
    onError('');
    const res = await masterUpdateUser(userId, {
      displayName: editDraft.displayName,
      username: editDraft.username,
      role: editDraft.role,
      studentNumber: editDraft.studentNumber,
      newPassword: editDraft.newPassword || undefined,
    });
    if (!res.ok) {
      onError(res.error ?? 'Could not update account.');
      return;
    }
    setEditingUserId(null);
    onFeedback('Account updated cleanly.');
  };

  const handleDeleteSnapshot = (id: string) => {
    const next = gradeSnapshots.filter((s) => s.id !== id);
    try {
      window.localStorage.setItem(SNAPSHOTS_STORAGE_KEY, JSON.stringify(next));
      setSnapshotsVersion((v) => v + 1);
      onFeedback('Deleted grade record.');
    } catch {
      onError('Could not update grade records.');
    }
  };

  const handleClearAllSnapshots = () => {
    try {
      window.localStorage.removeItem(SNAPSHOTS_STORAGE_KEY);
      setSnapshotsVersion((v) => v + 1);
      setConfirmKey(null);
      onFeedback('Cleared all saved grade records.');
    } catch {
      onError('Could not clear grade records.');
    }
  };

  const handleExportBackup = () => {
    const payload: Record<string, string | null> = {};
    for (const key of BACKUP_KEYS) {
      try {
        payload[key] = window.localStorage.getItem(key);
      } catch {
        payload[key] = null;
      }
    }
    const blob = new Blob(
      [JSON.stringify({ exportedAt: new Date().toISOString(), app: 'educore', data: payload }, null, 2)],
      { type: 'application/json' },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `educore-developer-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onFeedback('Full JSON backup downloaded.');
  };

  const handleImportBackup = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as { data?: Record<string, string | null> };
      if (!parsed || typeof parsed.data !== 'object' || !parsed.data) {
        onError('Invalid backup file format.');
        return;
      }
      for (const key of BACKUP_KEYS) {
        const val = parsed.data[key];
        if (typeof val === 'string') {
          window.localStorage.setItem(key, val);
        } else if (val === null) {
          window.localStorage.removeItem(key);
        }
      }
      masterReloadFromStorage();
      setSnapshotsVersion((v) => v + 1);
      onFeedback('Backup restored cleanly.');
    } catch {
      onError('Could not parse or restore that backup JSON file.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Omniscient Counters */}
      <div className="grid grid-cols-3 gap-2">
        {[
          { label: 'Schools', value: schools.length },
          { label: 'All Users', value: masterUsers.length },
          { label: 'ECR Templates', value: ecrTemplatesCount },
          { label: 'Grade Records', value: gradeSnapshots.length },
          { label: 'Announcements', value: masterAnnouncements.length },
          {
            label: 'Messages',
            value: masterChatMessages.length + masterPrivateMessages.length,
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-md border border-line bg-surface-muted/40 px-3 py-2.5"
          >
            <p className="text-[10px] font-medium uppercase tracking-wide text-ink-muted">
              {kpi.label}
            </p>
            <p className="mt-0.5 font-display text-lg font-semibold tabular-nums text-ink">
              {kpi.value}
            </p>
          </div>
        ))}
      </div>

      {/* Registered Schools */}
      <section className="space-y-2.5">
        <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted">
          <Building2 className="h-3.5 w-3.5 text-navy" aria-hidden="true" />
          All Registered Schools ({schools.length})
        </h3>
        <ul className="space-y-2">
          {schools.map((school) => {
            const isCurrent = activeSchool?.schoolSlug === school.schoolSlug;
            const confirmId = `school:${school.schoolSlug}`;
            return (
              <li
                key={school.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-surface px-3 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold text-ink">
                    {school.schoolName}{' '}
                    {isCurrent && (
                      <span className="font-mono text-[10px] font-normal text-verified">
                        (active)
                      </span>
                    )}
                  </p>
                  <p className="font-mono text-[11px] text-ink-muted">
                    educore.{school.schoolSlug}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  {!isCurrent && (
                    <button
                      type="button"
                      onClick={() => {
                        selectSchool(school.schoolSlug);
                        onFeedback(`Switched to educore.${school.schoolSlug}.`);
                      }}
                      className="min-h-[30px] rounded border border-line-strong px-2.5 font-medium text-ink hover:bg-surface-muted"
                    >
                      Switch
                    </button>
                  )}
                  {confirmKey === confirmId ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          masterDeleteSchool(school.schoolSlug);
                          setConfirmKey(null);
                          onFeedback(`Deleted school educore.${school.schoolSlug}.`);
                        }}
                        className="min-h-[30px] rounded bg-blocked px-2.5 font-medium text-white"
                      >
                        Confirm delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmKey(null)}
                        className="min-h-[30px] rounded border border-line px-2 text-ink-muted"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      aria-label={`Delete ${school.schoolName}`}
                      onClick={() => setConfirmKey(confirmId)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded border border-line text-ink-muted hover:bg-blocked-soft hover:text-blocked"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {/* All Users Across All Schools */}
      <section className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted">
            <Users className="h-3.5 w-3.5 text-navy" aria-hidden="true" />
            All Accounts ({filteredUsers.length})
          </h3>
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter name, @user, school…"
            className="min-h-[34px] w-48 rounded-md border border-line-strong bg-surface px-2.5 text-xs text-ink"
          />
        </div>

        <ul className="space-y-2">
          {filteredUsers.map((u) => {
            const isSelf = u.id === currentUser?.id;
            const isEditing = editingUserId === u.id;
            const confirmId = `user:${u.id}`;
            return (
              <li
                key={u.id}
                className="space-y-2.5 rounded-md border border-line bg-surface p-3 text-xs"
              >
                {isEditing ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-navy">Edit Account</span>
                      <button
                        type="button"
                        onClick={() => setEditingUserId(null)}
                        aria-label="Cancel edit"
                        className="text-ink-muted hover:text-ink"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <input
                        type="text"
                        placeholder="Full name"
                        value={editDraft.displayName}
                        onChange={(e) =>
                          setEditDraft((prev) => ({ ...prev, displayName: e.target.value }))
                        }
                        className="min-h-[36px] rounded border border-line-strong bg-surface px-2.5 text-xs text-ink"
                      />
                      <input
                        type="text"
                        placeholder="Username"
                        value={editDraft.username}
                        onChange={(e) =>
                          setEditDraft((prev) => ({ ...prev, username: e.target.value }))
                        }
                        className="min-h-[36px] rounded border border-line-strong bg-surface px-2.5 font-mono text-xs text-ink"
                      />
                      <select
                        value={editDraft.role}
                        disabled={isSelf}
                        onChange={(e) =>
                          setEditDraft((prev) => ({
                            ...prev,
                            role: e.target.value as SchoolRole,
                          }))
                        }
                        className="min-h-[36px] rounded border border-line-strong bg-surface px-2 text-xs text-ink disabled:opacity-60"
                      >
                        {ROLE_OPTIONS.map((r) => (
                          <option key={r.value} value={r.value}>
                            {r.label}
                          </option>
                        ))}
                      </select>
                      <PasswordInput
                        placeholder="Reset password (opt.)"
                        aria-label="Reset password"
                        value={editDraft.newPassword}
                        onChange={(e) =>
                          setEditDraft((prev) => ({ ...prev, newPassword: e.target.value }))
                        }
                        className="min-h-[36px] w-full rounded border border-line-strong bg-surface px-2.5 text-xs text-ink"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleSaveUserEdit(u.id)}
                      className="min-h-[34px] rounded bg-navy px-3 font-medium text-white hover:bg-navy-hover"
                    >
                      Save changes
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-ink">
                        {u.displayName}{' '}
                        {isSelf && (
                          <span className="font-mono text-[10px] font-normal text-navy">
                            (you)
                          </span>
                        )}
                      </p>
                      <p className="truncate font-mono text-[11px] text-ink-muted">
                        @{u.username} · {formatRoleLabel(u.role)} · {u.schoolSlug}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        aria-label={`Edit ${u.displayName}`}
                        onClick={() => startEditUser(u)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded border border-line text-ink-muted hover:bg-surface-muted hover:text-ink"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      {!isSelf &&
                        (confirmKey === confirmId ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                const res = masterDeleteUser(u.id);
                                setConfirmKey(null);
                                if (res.ok) onFeedback(`Deleted @${u.username}.`);
                                else onError(res.error ?? 'Could not delete account.');
                              }}
                              className="min-h-[30px] rounded bg-blocked px-2 font-medium text-white"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmKey(null)}
                              className="min-h-[30px] rounded border border-line px-1.5 text-ink-muted"
                            >
                              No
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            aria-label={`Delete ${u.displayName}`}
                            onClick={() => setConfirmKey(confirmId)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded border border-line text-ink-muted hover:bg-blocked-soft hover:text-blocked"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        ))}
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {/* Moderation: Announcements, Messages & Grade Records */}
      <section className="space-y-3 border-t border-line pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
            Quick Cleanup (Posts, Chats &amp; Grades)
          </h3>
          {gradeSnapshots.length > 0 &&
            (confirmKey === 'clear-grades' ? (
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={handleClearAllSnapshots}
                  className="min-h-[30px] rounded bg-blocked px-2.5 text-xs font-medium text-white"
                >
                  Confirm wipe grades
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmKey(null)}
                  className="min-h-[30px] rounded border border-line px-2 text-xs text-ink-muted"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmKey('clear-grades')}
                className="min-h-[30px] rounded border border-blocked/40 px-2.5 text-xs font-medium text-blocked hover:bg-blocked-soft"
              >
                Clear all grade records ({gradeSnapshots.length})
              </button>
            ))}
        </div>

        {masterAnnouncements.slice(0, 5).map((a) => (
          <div
            key={a.id}
            className="flex items-center justify-between gap-2 rounded border border-line px-3 py-2 text-xs"
          >
            <span className="truncate text-ink">
              <strong className="font-mono text-[10px] text-ink-muted">MEMO:</strong> {a.title}
            </span>
            <button
              type="button"
              aria-label={`Delete announcement ${a.title}`}
              onClick={() => {
                masterDeleteAnnouncement(a.id);
                onFeedback('Announcement deleted.');
              }}
              className="text-ink-muted hover:text-blocked"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        ))}

        {masterChatMessages.slice(-4).map((m) => (
          <div
            key={m.id}
            className="flex items-center justify-between gap-2 rounded border border-line px-3 py-2 text-xs"
          >
            <span className="truncate text-ink">
              <strong className="font-mono text-[10px] text-ink-muted">CHAT:</strong>{' '}
              {m.senderName}: {m.body}
            </span>
            <button
              type="button"
              aria-label="Delete chat message"
              onClick={() => {
                masterDeleteChatMessage(m.id);
                onFeedback('Chat message deleted.');
              }}
              className="text-ink-muted hover:text-blocked"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        ))}

        {masterPrivateMessages.slice(-4).map((pm) => (
          <div
            key={pm.id}
            className="flex items-center justify-between gap-2 rounded border border-line px-3 py-2 text-xs"
          >
            <span className="truncate text-ink">
              <strong className="font-mono text-[10px] text-ink-muted">DM:</strong>{' '}
              {pm.senderName} → {pm.recipientName}: {pm.body}
            </span>
            <button
              type="button"
              aria-label="Delete private message"
              onClick={() => {
                masterDeletePrivateMessage(pm.id);
                onFeedback('Private message deleted.');
              }}
              className="text-ink-muted hover:text-blocked"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        ))}

        {gradeSnapshots.slice(0, 4).map((s) => (
          <div
            key={s.id}
            className="flex items-center justify-between gap-2 rounded border border-line px-3 py-2 text-xs"
          >
            <span className="truncate text-ink">
              <strong className="font-mono text-[10px] text-ink-muted">GRADE:</strong>{' '}
              {s.student_label} — {s.offering_label} ({s.result.final_numeric_grade ?? '—'})
            </span>
            <button
              type="button"
              aria-label={`Delete grade record for ${s.student_label}`}
              onClick={() => handleDeleteSnapshot(s.id)}
              className="text-ink-muted hover:text-blocked"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        ))}
      </section>

      {/* Full Backup / Restore */}
      <section className="space-y-2.5 border-t border-line pt-4">
        <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted">
          <Database className="h-3.5 w-3.5 text-navy" aria-hidden="true" />
          Full Data Backup &amp; Restore
        </h3>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleExportBackup}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-muted"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export JSON Backup
          </button>
          <button
            type="button"
            onClick={() => restoreInputRef.current?.click()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-muted"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            Restore JSON Backup
          </button>
          <input
            ref={restoreInputRef}
            type="file"
            accept="application/json,.json"
            onChange={(e) => void handleImportBackup(e)}
            className="sr-only"
          />
        </div>
      </section>
    </div>
  );
}
