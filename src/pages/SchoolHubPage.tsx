import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  Hash,
  Lock,
  Megaphone,
  MessageSquareLock,
  MessageSquareText,
  Pencil,
  Pin,
  PinOff,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { useSchool } from '../features/school/SchoolContext';
import { formatRoleLabel, type ChatChannel } from '../features/school/schoolTypes';

const CHANNELS: Array<{ id: ChatChannel; label: string; description: string }> = [
  { id: 'general', label: 'General Staff', description: 'Everyday coordination & quick questions' },
  { id: 'academics', label: 'Academic Team', description: 'Grades, deadlines & subject alignment' },
  {
    id: 'announcements',
    label: 'Announcements Chat',
    description: 'Discuss school memos & reminders',
  },
];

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

export function SchoolHubPage() {
  const {
    brandDomain,
    currentUser,
    users,
    isAdmin,
    announcements,
    chatMessages,
    privateMessages,
    settings,
    unreadAnnouncementsCount,
    postAnnouncement,
    togglePinAnnouncement,
    deleteAnnouncement,
    sendChatMessage,
    editChatMessage,
    deleteChatMessage,
    sendPrivateMessage,
    editPrivateMessage,
    deletePrivateMessage,
    markAnnouncementsRead,
  } = useSchool();

  const [tab, setTab] = useState<'announcements' | 'chat' | 'private'>('announcements');
  const [channel, setChannel] = useState<ChatChannel>('general');

  // Announcement composer
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [isPinned, setIsPinned] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Faculty channel chat composer & inline edit
  const [chatDraft, setChatDraft] = useState('');
  const [editingChatId, setEditingChatId] = useState<string | null>(null);
  const [editingChatBody, setEditingChatBody] = useState('');

  // Student private inbox (1-to-1 DMs)
  const studentContacts = useMemo(
    () => users.filter((u) => u.isActive && u.role === 'student'),
    [users],
  );
  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    studentContacts[0]?.id ?? '',
  );
  const [dmDraft, setDmDraft] = useState('');
  const [editingDmId, setEditingDmId] = useState<string | null>(null);
  const [editingDmBody, setEditingDmBody] = useState('');

  useEffect(() => {
    if (!selectedStudentId && studentContacts[0]) {
      setSelectedStudentId(studentContacts[0].id);
    }
  }, [selectedStudentId, studentContacts]);

  useEffect(() => {
    if (unreadAnnouncementsCount > 0) {
      markAnnouncementsRead();
    }
  }, [unreadAnnouncementsCount, markAnnouncementsRead]);

  const sortedAnnouncements = [...announcements].sort((a, b) => {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
    return b.createdAt.localeCompare(a.createdAt);
  });

  const channelMessages = chatMessages.filter((m) => m.channel === channel);
  const activeChannelMeta = CHANNELS.find((c) => c.id === channel) ?? CHANNELS[0];

  const dmThread = useMemo(() => {
    if (!currentUser || !selectedStudentId) return [];
    return privateMessages.filter(
      (m) =>
        (m.senderId === currentUser.id && m.recipientId === selectedStudentId) ||
        (m.senderId === selectedStudentId && m.recipientId === currentUser.id),
    );
  }, [privateMessages, currentUser, selectedStudentId]);

  const activeStudent = studentContacts.find((s) => s.id === selectedStudentId) ?? null;

  const handlePostAnnouncement = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);
    const res = postAnnouncement({ title, body, isPinned });
    if (!res.ok) {
      setError(res.error ?? 'Could not post announcement.');
      return;
    }
    setTitle('');
    setBody('');
    setIsPinned(false);
    setNotice('Announcement posted.');
  };

  const handleSendChat = (event: FormEvent) => {
    event.preventDefault();
    if (!chatDraft.trim()) return;
    const res = sendChatMessage(channel, chatDraft);
    if (res.ok) setChatDraft('');
  };

  const handleSaveChatEdit = (id: string) => {
    const res = editChatMessage(id, editingChatBody);
    if (res.ok) {
      setEditingChatId(null);
      setEditingChatBody('');
    }
  };

  const handleSendDm = (event: FormEvent) => {
    event.preventDefault();
    if (!selectedStudentId || !dmDraft.trim()) return;
    const res = sendPrivateMessage(selectedStudentId, dmDraft);
    if (res.ok) setDmDraft('');
  };

  const handleSaveDmEdit = (id: string) => {
    const res = editPrivateMessage(id, editingDmBody);
    if (res.ok) {
      setEditingDmId(null);
      setEditingDmBody('');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        kicker={`${brandDomain}/faculty · Messages & Announcements`}
        title="School Hub & Private Inbox"
        description="Publish memos, collaborate in faculty channels (edit or delete your own messages anytime), and reply privately to students."
      />

      {/* Tabs */}
      <div className="flex gap-1 overflow-x-auto border-b border-line" role="tablist" aria-label="School Hub views">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'announcements'}
          onClick={() => setTab('announcements')}
          className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 border-b-2 px-4 text-sm font-medium transition-colors ${
            tab === 'announcements'
              ? 'border-navy text-ink'
              : 'border-transparent text-ink-muted hover:text-ink'
          }`}
        >
          <Megaphone className="h-4 w-4" aria-hidden="true" />
          Announcements ({announcements.length})
        </button>

        {settings.enableChat && (
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'chat'}
            onClick={() => setTab('chat')}
            className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 border-b-2 px-4 text-sm font-medium transition-colors ${
              tab === 'chat'
                ? 'border-navy text-ink'
                : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            <MessageSquareText className="h-4 w-4" aria-hidden="true" />
            Faculty Chat ({chatMessages.length})
          </button>
        )}

        <button
          type="button"
          role="tab"
          aria-selected={tab === 'private'}
          onClick={() => setTab('private')}
          className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 border-b-2 px-4 text-sm font-medium transition-colors ${
            tab === 'private'
              ? 'border-navy text-ink'
              : 'border-transparent text-ink-muted hover:text-ink'
          }`}
        >
          <MessageSquareLock className="h-4 w-4" aria-hidden="true" />
          Student Inbox ({privateMessages.length})
        </button>
      </div>

      {tab === 'announcements' && (
        <div className="grid gap-6 lg:grid-cols-[0.95fr_1.45fr]">
          <section className="rounded-lg border border-line bg-surface p-5">
            <h2 className="text-sm font-semibold text-ink">Post an announcement</h2>
            <p className="mt-1 text-xs text-ink-muted">
              Visible to all signed-in faculty and students in {brandDomain}.
            </p>

            <form onSubmit={handlePostAnnouncement} className="mt-4 space-y-3.5">
              <div>
                <label htmlFor="ann-title" className="block text-xs font-medium text-ink">
                  Headline
                </label>
                <input
                  id="ann-title"
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Term 1 grading deadline"
                  className="mt-1 block min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink focus:border-navy focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="ann-body" className="block text-xs font-medium text-ink">
                  Message
                </label>
                <textarea
                  id="ann-body"
                  rows={4}
                  required
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Write clear details, dates, and who needs to act."
                  className="mt-1 block w-full rounded-md border border-line-strong bg-surface px-3 py-2.5 text-sm text-ink focus:border-navy focus:outline-none"
                />
              </div>

              {isAdmin && (
                <label className="flex min-h-[36px] cursor-pointer items-center gap-2 text-xs font-medium text-ink-secondary">
                  <input
                    type="checkbox"
                    checked={isPinned}
                    onChange={(e) => setIsPinned(e.target.checked)}
                    className="h-4 w-4 rounded border-line-strong accent-navy"
                  />
                  Pin to top of announcements
                </label>
              )}

              {error && (
                <p role="alert" className="text-xs font-medium text-blocked">
                  {error}
                </p>
              )}
              {notice && (
                <p role="status" className="text-xs font-medium text-verified">
                  {notice}
                </p>
              )}

              <button
                type="submit"
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md bg-navy px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-navy-hover"
              >
                <Megaphone className="h-4 w-4" aria-hidden="true" />
                Publish announcement
              </button>
            </form>
          </section>

          <section className="space-y-3" aria-label="Published announcements">
            {sortedAnnouncements.length === 0 ? (
              <div className="rounded-lg border border-line bg-surface px-6 py-10 text-center text-sm text-ink-secondary">
                <p className="font-medium text-ink">No announcements yet</p>
                <p className="mt-1 text-xs text-ink-muted">
                  Post your first school update using the form beside this feed.
                </p>
              </div>
            ) : (
              sortedAnnouncements.map((item) => (
                <article
                  key={item.id}
                  className={`rounded-lg border bg-surface p-5 ${
                    item.isPinned ? 'border-navy/40' : 'border-line'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        {item.isPinned && (
                          <span className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-navy">
                            <Pin className="h-3 w-3" aria-hidden="true" />
                            PINNED
                          </span>
                        )}
                        <h3 className="text-[15px] font-semibold text-ink">{item.title}</h3>
                      </div>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        {item.authorName} · {formatRoleLabel(item.authorRole)} ·{' '}
                        {formatShortTime(item.createdAt)}
                      </p>
                    </div>

                    {isAdmin && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => togglePinAnnouncement(item.id)}
                          aria-label={item.isPinned ? 'Unpin announcement' : 'Pin announcement'}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
                        >
                          {item.isPinned ? (
                            <PinOff className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <Pin className="h-4 w-4" aria-hidden="true" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteAnnouncement(item.id)}
                          aria-label="Delete announcement"
                          className="inline-flex h-9 w-9 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-blocked-soft hover:text-blocked"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                  <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-ink-secondary">
                    {item.body}
                  </p>
                </article>
              ))
            )}
          </section>
        </div>
      )}

      {tab === 'chat' && (
        <div className="grid gap-4 overflow-hidden rounded-lg border border-line bg-surface lg:grid-cols-[240px_1fr]">
          <aside className="border-b border-line bg-surface-muted/40 p-3 lg:border-b-0 lg:border-r">
            <p className="px-2 pb-2 text-xs font-medium text-ink-muted">Channels</p>
            <ul className="space-y-1">
              {CHANNELS.map((ch) => {
                const count = chatMessages.filter((m) => m.channel === ch.id).length;
                const active = ch.id === channel;
                return (
                  <li key={ch.id}>
                    <button
                      type="button"
                      onClick={() => setChannel(ch.id)}
                      className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-md px-3 text-left text-sm font-medium transition-colors ${
                        active
                          ? 'bg-navy text-white'
                          : 'text-ink-secondary hover:bg-surface-muted hover:text-ink'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <Hash className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span className="truncate">{ch.label}</span>
                      </span>
                      <span
                        className={`font-mono text-[11px] tabular-nums ${
                          active ? 'text-white/80' : 'text-ink-muted'
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </aside>

          <section className="flex min-h-[440px] flex-col">
            <div className="border-b border-line px-5 py-3.5">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                <Hash className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                {activeChannelMeta.label}
              </h2>
              <p className="text-xs text-ink-muted">{activeChannelMeta.description}</p>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
              {channelMessages.length === 0 ? (
                <p className="py-12 text-center text-sm text-ink-muted">
                  No messages in #{activeChannelMeta.label} yet. Say hello to start the thread.
                </p>
              ) : (
                channelMessages.map((msg) => {
                  const isMine = msg.senderId === currentUser?.id;
                  const canDelete = isMine || isAdmin;
                  const isEditing = editingChatId === msg.id;
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                    >
                      <div className="mb-1 flex items-center gap-2 text-[11px] text-ink-muted">
                        <span>
                          <span className="font-medium text-ink-secondary">{msg.senderName}</span> ·{' '}
                          {formatRoleLabel(msg.senderRole)} · {formatShortTime(msg.createdAt)}
                          {msg.editedAt ? ' (edited)' : ''}
                        </span>
                        {!isEditing && (isMine || canDelete) && (
                          <span className="inline-flex items-center gap-1">
                            {isMine && (
                              <button
                                type="button"
                                aria-label="Edit message"
                                onClick={() => {
                                  setEditingChatId(msg.id);
                                  setEditingChatBody(msg.body);
                                }}
                                className="hover:text-ink"
                              >
                                <Pencil className="h-3 w-3" aria-hidden="true" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                aria-label="Delete message"
                                onClick={() => deleteChatMessage(msg.id)}
                                className="hover:text-blocked"
                              >
                                <Trash2 className="h-3 w-3" aria-hidden="true" />
                              </button>
                            )}
                          </span>
                        )}
                      </div>

                      {isEditing ? (
                        <div className="flex w-full max-w-[85%] items-center gap-2 sm:max-w-[70%]">
                          <input
                            type="text"
                            value={editingChatBody}
                            onChange={(e) => setEditingChatBody(e.target.value)}
                            className="min-h-[38px] flex-1 rounded-md border border-navy bg-surface px-3 text-sm text-ink focus:outline-none"
                          />
                          <button
                            type="button"
                            aria-label="Save message edit"
                            onClick={() => handleSaveChatEdit(msg.id)}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-md bg-navy text-white"
                          >
                            <Check className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            aria-label="Cancel message edit"
                            onClick={() => setEditingChatId(null)}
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
              onSubmit={handleSendChat}
              className="flex items-center gap-2 border-t border-line bg-surface p-3 sm:p-4"
            >
              <label htmlFor="chat-composer" className="sr-only">
                Message #{activeChannelMeta.label}
              </label>
              <input
                id="chat-composer"
                type="text"
                value={chatDraft}
                onChange={(e) => setChatDraft(e.target.value)}
                placeholder={`Message #${activeChannelMeta.label}`}
                className="min-h-[44px] flex-1 rounded-md border border-line-strong bg-surface px-3.5 text-sm text-ink placeholder:text-ink-muted/70 focus:border-navy focus:outline-none"
              />
              <button
                type="submit"
                disabled={!chatDraft.trim()}
                aria-label="Send message"
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md bg-navy px-4 text-sm font-medium text-white transition-colors hover:bg-navy-hover disabled:opacity-50"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Send</span>
              </button>
            </form>
          </section>
        </div>
      )}

      {tab === 'private' && (
        <div className="grid gap-4 overflow-hidden rounded-lg border border-line bg-surface lg:grid-cols-[240px_1fr]">
          <aside className="border-b border-line bg-surface-muted/40 p-3 lg:border-b-0 lg:border-r">
            <p className="flex items-center gap-1.5 px-2 pb-2 text-xs font-medium text-ink-muted">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              Students ({studentContacts.length})
            </p>
            {studentContacts.length === 0 ? (
              <p className="px-2 py-4 text-xs text-ink-muted">
                No students registered yet. Students can join at <span className="font-mono">{brandDomain}/student</span>.
              </p>
            ) : (
              <ul className="space-y-1">
                {studentContacts.map((stu) => {
                  const active = stu.id === selectedStudentId;
                  return (
                    <li key={stu.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedStudentId(stu.id)}
                        className={`flex min-h-[46px] w-full flex-col justify-center rounded-md px-3 py-1.5 text-left transition-colors ${
                          active
                            ? 'bg-navy text-white'
                            : 'text-ink hover:bg-surface-muted'
                        }`}
                      >
                        <span className="truncate text-sm font-medium">{stu.displayName}</span>
                        <span
                          className={`truncate font-mono text-[11px] ${
                            active ? 'text-white/80' : 'text-ink-muted'
                          }`}
                        >
                          {stu.studentNumber || `@${stu.username}`}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </aside>

          <section className="flex min-h-[440px] flex-col">
            <div className="border-b border-line px-5 py-3.5">
              <h2 className="text-sm font-semibold text-ink">
                {activeStudent ? activeStudent.displayName : 'Select a student'}
              </h2>
              <p className="text-xs text-ink-muted">
                1-to-1 private thread — only you and this student can view or reply.
              </p>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
              {dmThread.length === 0 ? (
                <p className="py-12 text-center text-sm text-ink-muted">
                  No private messages with this student yet.
                </p>
              ) : (
                dmThread.map((msg) => {
                  const isMine = msg.senderId === currentUser?.id;
                  const isEditing = editingDmId === msg.id;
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
                              aria-label="Edit private message"
                              onClick={() => {
                                setEditingDmId(msg.id);
                                setEditingDmBody(msg.body);
                              }}
                              className="hover:text-ink"
                            >
                              <Pencil className="h-3 w-3" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              aria-label="Delete private message"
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
                            value={editingDmBody}
                            onChange={(e) => setEditingDmBody(e.target.value)}
                            className="min-h-[38px] flex-1 rounded-md border border-navy bg-surface px-3 text-sm text-ink focus:outline-none"
                          />
                          <button
                            type="button"
                            aria-label="Save edited message"
                            onClick={() => handleSaveDmEdit(msg.id)}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-md bg-navy text-white"
                          >
                            <Check className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            aria-label="Cancel edit"
                            onClick={() => setEditingDmId(null)}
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
              onSubmit={handleSendDm}
              className="flex items-center gap-2 border-t border-line bg-surface p-3 sm:p-4"
            >
              <label htmlFor="fac-dm" className="sr-only">
                Reply privately
              </label>
              <input
                id="fac-dm"
                type="text"
                disabled={!activeStudent}
                value={dmDraft}
                onChange={(e) => setDmDraft(e.target.value)}
                placeholder={
                  activeStudent
                    ? `Reply privately to ${activeStudent.displayName}…`
                    : 'Select a student first'
                }
                className="min-h-[44px] flex-1 rounded-md border border-line-strong bg-surface px-3.5 text-sm text-ink focus:border-navy focus:outline-none disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={!activeStudent || !dmDraft.trim()}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md bg-navy px-4 text-sm font-medium text-white hover:bg-navy-hover disabled:opacity-50"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Send</span>
              </button>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
