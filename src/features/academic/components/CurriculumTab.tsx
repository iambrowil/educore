import { useState, type FormEvent } from 'react';
import {
  curriculumSchema,
  extractFieldErrors,
  gradeLevelSchema,
  learningAreaSchema,
} from '../academicSchemas';
import {
  createGradeLevel,
  createLearningArea,
  createSchoolCurriculum,
  updateLearningArea,
} from '../academicService';
import type {
  CurriculumRecord,
  CurriculumVersionRecord,
  GradeLevelRecord,
  GradeStage,
  LearningAreaRecord,
} from '../academicTypes';

interface CurriculumTabProps {
  view: 'catalog' | 'subjects';
  schoolId: string | null;
  canManage: boolean;
  isLive: boolean;
  gradeLevels: GradeLevelRecord[];
  curricula: CurriculumRecord[];
  curriculumVersions: CurriculumVersionRecord[];
  learningAreas: LearningAreaRecord[];
  onRefresh: () => Promise<void>;
}

export function CurriculumTab({
  view,
  schoolId,
  canManage,
  isLive,
  gradeLevels,
  curricula,
  curriculumVersions,
  learningAreas,
  onRefresh,
}: CurriculumTabProps) {
  const [glCode, setGlCode] = useState('');
  const [glLabel, setGlLabel] = useState('');
  const [glStage, setGlStage] = useState<GradeStage>('junior_high');
  const [glOrder, setGlOrder] = useState('7');
  const [glErrors, setGlErrors] = useState<Record<string, string>>({});
  const [glNotice, setGlNotice] = useState<string | null>(null);

  const [currCode, setCurrCode] = useState('');
  const [currTitle, setCurrTitle] = useState('');
  const [currAuthority, setCurrAuthority] = useState('');
  const [currErrors, setCurrErrors] = useState<Record<string, string>>({});
  const [currNotice, setCurrNotice] = useState<string | null>(null);

  const [laVersionId, setLaVersionId] = useState('');
  const [laCode, setLaCode] = useState('');
  const [laTitle, setLaTitle] = useState('');
  const [laTrack, setLaTrack] = useState('');
  const [laErrors, setLaErrors] = useState<Record<string, string>>({});
  const [laNotice, setLaNotice] = useState<string | null>(null);
  const [editingSubjectId, setEditingSubjectId] = useState<string | null>(null);
  const [editSubjectCode, setEditSubjectCode] = useState('');
  const [editSubjectTitle, setEditSubjectTitle] = useState('');
  const [editSubjectTrack, setEditSubjectTrack] = useState('');
  const [editSubjectError, setEditSubjectError] = useState<string | null>(null);
  const [editSubjectNotice, setEditSubjectNotice] = useState<string | null>(null);


  const activeVersionId = laVersionId || curriculumVersions[0]?.id || '';

  const handleAddGrade = async (event: FormEvent) => {
    event.preventDefault();
    setGlErrors({});
    setGlNotice(null);

    const parsed = gradeLevelSchema.safeParse({
      code: glCode,
      label: glLabel,
      stage: glStage,
      sort_order: glOrder,
    });
    if (!parsed.success) {
      setGlErrors(extractFieldErrors(parsed.error));
      return;
    }

    if (!isLive || !schoolId) {
      setGlNotice('Grade level validated. Connect Supabase to persist records.');
      return;
    }

    const res = await createGradeLevel(schoolId, parsed.data);
    if (!res.ok) {
      setGlErrors({ form: res.error ?? 'Could not save grade level.' });
      return;
    }

    setGlCode('');
    setGlLabel('');
    setGlNotice('Grade level saved.');
    await onRefresh();
  };

  const handleAddCurriculum = async (event: FormEvent) => {
    event.preventDefault();
    setCurrErrors({});
    setCurrNotice(null);

    const parsed = curriculumSchema.safeParse({
      code: currCode,
      title: currTitle,
      issuing_authority: currAuthority,
    });
    if (!parsed.success) {
      setCurrErrors(extractFieldErrors(parsed.error));
      return;
    }

    if (!isLive || !schoolId) {
      setCurrNotice('School curriculum validated. Connect Supabase to save with version v1.');
      return;
    }

    const res = await createSchoolCurriculum(schoolId, parsed.data);
    if (!res.ok) {
      setCurrErrors({ form: res.error ?? 'Could not save curriculum.' });
      return;
    }

    setCurrCode('');
    setCurrTitle('');
    setCurrAuthority('');
    setCurrNotice('Curriculum and initial version v1 saved.');
    await onRefresh();
  };

  const beginEditSubject = (subject: LearningAreaRecord) => {
    setEditingSubjectId(subject.id);
    setEditSubjectCode(subject.code);
    setEditSubjectTitle(subject.title);
    setEditSubjectTrack(subject.track ?? '');
    setEditSubjectError(null);
    setEditSubjectNotice(null);
  };

  const handleUpdateSubject = async (event: FormEvent) => {
    event.preventDefault();
    setEditSubjectError(null);
    setEditSubjectNotice(null);
    if (!schoolId || !isLive || !editingSubjectId) return;
    if (!editSubjectCode.trim() || !editSubjectTitle.trim()) {
      setEditSubjectError('Subject code and title are required.');
      return;
    }
    const result = await updateLearningArea(schoolId, editingSubjectId, {
      code: editSubjectCode.trim(),
      title: editSubjectTitle.trim(),
      track: editSubjectTrack.trim(),
    });
    if (!result.ok) {
      setEditSubjectError(result.error ?? 'Could not update this subject.');
      return;
    }
    setEditSubjectNotice('Subject updated.');
    setEditingSubjectId(null);
    await onRefresh();
  };

  const handleAddSubject = async (event: FormEvent) => {
    event.preventDefault();
    setLaErrors({});
    setLaNotice(null);

    const parsed = learningAreaSchema.safeParse({
      curriculum_version_id: activeVersionId || '00000000-0000-4000-8000-000000000001',
      code: laCode,
      title: laTitle,
      track: laTrack,
    });
    if (!parsed.success) {
      setLaErrors(extractFieldErrors(parsed.error));
      return;
    }

    if (!isLive || !schoolId) {
      setLaNotice('Learning area validated. Connect Supabase to save subjects.');
      return;
    }

    const res = await createLearningArea(schoolId, parsed.data);
    if (!res.ok) {
      setLaErrors({ form: res.error ?? 'Could not save learning area.' });
      return;
    }

    setLaCode('');
    setLaTitle('');
    setLaTrack('');
    setLaNotice('Learning area saved.');
    await onRefresh();
  };

  const getCurriculumTitle = (id: string) =>
    curricula.find((c) => c.id === id)?.title ?? 'Curriculum';

  return (
    <div className="space-y-8">
      <div className={view === 'subjects' ? "grid gap-6 lg:grid-cols-1" : "grid gap-6 lg:grid-cols-2"}>
        {view === 'catalog' && (
        /* Grade Level Form */
        <section className="rounded-lg border border-line bg-surface p-5">
          <h2 className="text-base font-semibold text-ink">Add Grade Level</h2>
          <form onSubmit={handleAddGrade} noValidate className="mt-4 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="gl-code" className="block text-xs font-medium text-ink">Code</label>
                <input
                  id="gl-code"
                  type="text"
                  value={glCode}
                  onChange={(e) => setGlCode(e.target.value)}
                  placeholder="G7"
                  disabled={isLive && !canManage}
                  className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
                />
                {glErrors.code && <p className="mt-1 text-xs text-blocked">{glErrors.code}</p>}
              </div>
              <div>
                <label htmlFor="gl-order" className="block text-xs font-medium text-ink">Order</label>
                <input
                  id="gl-order"
                  type="number"
                  min={0}
                  max={99}
                  value={glOrder}
                  onChange={(e) => setGlOrder(e.target.value)}
                  disabled={isLive && !canManage}
                  className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink tabular-nums focus:border-navy focus:outline-none disabled:bg-surface-muted"
                />
              </div>
            </div>
            <div>
              <label htmlFor="gl-label" className="block text-xs font-medium text-ink">Label</label>
              <input
                id="gl-label"
                type="text"
                value={glLabel}
                onChange={(e) => setGlLabel(e.target.value)}
                placeholder="Grade 7"
                disabled={isLive && !canManage}
                className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
              />
              {glErrors.label && <p className="mt-1 text-xs text-blocked">{glErrors.label}</p>}
            </div>
            <div>
              <label htmlFor="gl-stage" className="block text-xs font-medium text-ink">Stage</label>
              <select
                id="gl-stage"
                value={glStage}
                onChange={(e) => setGlStage(e.target.value as GradeStage)}
                disabled={isLive && !canManage}
                className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
              >
                <option value="kindergarten">Kindergarten</option>
                <option value="elementary">Elementary</option>
                <option value="junior_high">Junior High School</option>
                <option value="senior_high">Senior High School</option>
                <option value="custom">Custom</option>
              </select>
            </div>
            {glErrors.form && <p role="alert" className="text-xs text-blocked">{glErrors.form}</p>}
            {glNotice && <p role="status" className="text-xs text-verified">{glNotice}</p>}
            <button
              type="submit"
              disabled={isLive && !canManage}
              className="min-h-[44px] w-full rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-hover disabled:opacity-60"
            >
              {isLive ? 'Save grade level' : 'Validate grade level'}
            </button>
          </form>
        </section>

        
        )}

        {view === 'catalog' && (
        /* School Curriculum Form */
        <section className="rounded-lg border border-line bg-surface p-5">
          <h2 className="text-base font-semibold text-ink">Add School Curriculum</h2>
          <p className="mt-1 text-xs text-ink-muted">
            Shared global baselines remain read-only; schools add their own versions here.
          </p>
          <form onSubmit={handleAddCurriculum} noValidate className="mt-3 space-y-3">
            <div>
              <label htmlFor="curr-code" className="block text-xs font-medium text-ink">Code</label>
              <input
                id="curr-code"
                type="text"
                value={currCode}
                onChange={(e) => setCurrCode(e.target.value)}
                placeholder="SCHOOL_CURR_2026"
                disabled={isLive && !canManage}
                className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
              />
              {currErrors.code && <p className="mt-1 text-xs text-blocked">{currErrors.code}</p>}
            </div>
            <div>
              <label htmlFor="curr-title" className="block text-xs font-medium text-ink">Title</label>
              <input
                id="curr-title"
                type="text"
                value={currTitle}
                onChange={(e) => setCurrTitle(e.target.value)}
                placeholder="Curriculum title"
                disabled={isLive && !canManage}
                className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
              />
              {currErrors.title && <p className="mt-1 text-xs text-blocked">{currErrors.title}</p>}
            </div>
            <div>
              <label htmlFor="curr-auth" className="block text-xs font-medium text-ink">Issuing authority (optional)</label>
              <input
                id="curr-auth"
                type="text"
                value={currAuthority}
                onChange={(e) => setCurrAuthority(e.target.value)}
                placeholder="e.g., School Academic Council"
                disabled={isLive && !canManage}
                className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
              />
            </div>
            {currErrors.form && <p role="alert" className="text-xs text-blocked">{currErrors.form}</p>}
            {currNotice && <p role="status" className="text-xs text-verified">{currNotice}</p>}
            <button
              type="submit"
              disabled={isLive && !canManage}
              className="min-h-[44px] w-full rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-hover disabled:opacity-60"
            >
              {isLive ? 'Save curriculum' : 'Validate curriculum'}
            </button>
          </form>
        </section>

        
        )}

        {view === 'subjects' && (
        /* Learning Area / Subject Form */
        <section className="rounded-lg border border-line bg-surface p-5">
          <h2 className="text-base font-semibold text-ink">Add Learning Area / Subject</h2>
          <form onSubmit={handleAddSubject} noValidate className="mt-4 space-y-3">
            <div>
              <label htmlFor="la-cv" className="block text-xs font-medium text-ink">Curriculum version</label>
              <select
                id="la-cv"
                value={activeVersionId}
                onChange={(e) => setLaVersionId(e.target.value)}
                disabled={!isLive || !canManage || curriculumVersions.length === 0}
                className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
              >
                {curriculumVersions.length === 0 ? (
                  <option value="">No curriculum versions yet</option>
                ) : (
                  curriculumVersions.map((cv) => (
                    <option key={cv.id} value={cv.id}>
                      {getCurriculumTitle(cv.curriculum_id)} · {cv.version_label}
                      {cv.school_id === null ? ' (Global)' : ''}
                    </option>
                  ))
                )}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="la-code" className="block text-xs font-medium text-ink">Code</label>
                <input
                  id="la-code"
                  type="text"
                  value={laCode}
                  onChange={(e) => setLaCode(e.target.value)}
                  placeholder="MATH7"
                  disabled={isLive && !canManage}
                  className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
                />
                {laErrors.code && <p className="mt-1 text-xs text-blocked">{laErrors.code}</p>}
              </div>
              <div>
                <label htmlFor="la-track" className="block text-xs font-medium text-ink">Track (optional)</label>
                <input
                  id="la-track"
                  type="text"
                  value={laTrack}
                  onChange={(e) => setLaTrack(e.target.value)}
                  placeholder="STEM / Core"
                  disabled={isLive && !canManage}
                  className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
                />
              </div>
            </div>
            <div>
              <label htmlFor="la-title" className="block text-xs font-medium text-ink">Subject title</label>
              <input
                id="la-title"
                type="text"
                value={laTitle}
                onChange={(e) => setLaTitle(e.target.value)}
                placeholder="Mathematics 7"
                disabled={isLive && !canManage}
                className="mt-1 min-h-[44px] w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus:border-navy focus:outline-none disabled:bg-surface-muted"
              />
              {laErrors.title && <p className="mt-1 text-xs text-blocked">{laErrors.title}</p>}
            </div>
            {laErrors.form && <p role="alert" className="text-xs text-blocked">{laErrors.form}</p>}
            {laNotice && <p role="status" className="text-xs text-verified">{laNotice}</p>}
            <button
              type="submit"
              disabled={isLive && !canManage}
              className="min-h-[44px] w-full rounded-md bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy-hover disabled:opacity-60"
            >
              {isLive ? 'Save learning area' : 'Validate learning area'}
            </button>
          </form>
        </section>

        )}

              </div>

      {/* Live Records Summary */}
      <div className="grid gap-6 md:grid-cols-2">
        {view === 'catalog' && <section className="overflow-hidden rounded-lg border border-line bg-surface">
          <div className="border-b border-line px-5 py-3.5">
            <h3 className="text-sm font-semibold text-ink">Grade Levels ({gradeLevels.length})</h3>
          </div>
          {gradeLevels.length === 0 ? (
            <p className="px-5 py-5 text-sm text-ink-secondary">
              {isLive ? 'No grade levels added yet.' : 'Connect Supabase to view live grade levels.'}
            </p>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {gradeLevels.map((gl) => (
                <li key={gl.id} className="flex items-center justify-between px-5 py-3">
                  <span className="font-medium text-ink">
                    {gl.label} <span className="font-mono text-xs text-ink-muted">({gl.code})</span>
                  </span>
                  <span className="text-xs text-ink-secondary capitalize">
                    {gl.stage.replace('_', ' ')}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>}

        {view === 'subjects' && <section className="overflow-hidden rounded-lg border border-line bg-surface">
          {editSubjectNotice && <p role="status" className="border-b border-line px-5 py-3 text-xs text-verified">{editSubjectNotice}</p>}
          <div className="border-b border-line px-5 py-3.5">
            <h3 className="text-sm font-semibold text-ink">Subjects ({learningAreas.length})</h3>
          </div>
          {learningAreas.length === 0 ? (
            <p className="px-5 py-5 text-sm text-ink-secondary">
              {isLive ? 'No learning areas added yet.' : 'Connect Supabase to view live learning areas.'}
            </p>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {learningAreas.map((la) => (
                <li key={la.id} className="border-b border-line last:border-b-0 px-5 py-3">
                  {editingSubjectId === la.id ? (
                    <form onSubmit={handleUpdateSubject} className="grid gap-2 sm:grid-cols-[120px_minmax(0,1fr)_140px_auto]">
                      <label className="sr-only" htmlFor={`subject-code-${la.id}`}>Subject code</label>
                      <input id={`subject-code-${la.id}`} required value={editSubjectCode} onChange={(event) => setEditSubjectCode(event.target.value)} className="min-h-[40px] rounded-md border border-line-strong bg-surface px-2.5 text-xs text-ink" />
                      <label className="sr-only" htmlFor={`subject-title-${la.id}`}>Subject title</label>
                      <input id={`subject-title-${la.id}`} required value={editSubjectTitle} onChange={(event) => setEditSubjectTitle(event.target.value)} className="min-h-[40px] rounded-md border border-line-strong bg-surface px-2.5 text-xs text-ink" />
                      <label className="sr-only" htmlFor={`subject-track-${la.id}`}>Track</label>
                      <input id={`subject-track-${la.id}`} value={editSubjectTrack} onChange={(event) => setEditSubjectTrack(event.target.value)} placeholder="Track" className="min-h-[40px] rounded-md border border-line-strong bg-surface px-2.5 text-xs text-ink" />
                      <div className="flex gap-2">
                        <button type="submit" className="min-h-[40px] rounded-md bg-navy px-3 text-xs font-medium text-white">Save</button>
                        <button type="button" onClick={() => setEditingSubjectId(null)} className="min-h-[40px] rounded-md border border-line-strong px-3 text-xs text-ink">Cancel</button>
                      </div>
                      {editSubjectError && <p role="alert" className="text-xs text-blocked sm:col-span-4">{editSubjectError}</p>}
                    </form>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="font-medium text-ink">
                        {la.title} <span className="font-mono text-xs text-ink-muted">({la.code})</span>
                        <span className="ml-2 text-xs font-normal text-ink-muted">{la.track || 'General'}</span>
                      </span>
                      <button type="button" disabled={!isLive || !canManage} onClick={() => beginEditSubject(la)} className="min-h-[40px] rounded-md border border-line-strong px-3 text-xs font-medium text-ink hover:bg-surface-muted disabled:opacity-50">Edit subject</button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>}
      </div>
    </div>
  );
}
