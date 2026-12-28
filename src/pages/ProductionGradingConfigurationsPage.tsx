import { PageContainer } from '../components/ui/PageContainer';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../features/auth/AuthContext';
import { supabase } from '../lib/supabase';
import { fetchSchoolTemplates, fetchTemplateMappings } from '../features/templates/templateService';
import type { SavedTemplateRecord, SavedTemplateVersionRecord } from '../features/templates/templateTypes';

type GradingComponent = {
  key?: string;
  label?: string;
  assessment_mode?: 'numerical' | 'descriptive' | 'rubric' | 'competency';
  max_score?: number | null;
  weight_percent?: number | null;
  [key: string]: unknown;
};

type ConfigRow = {
  id: string;
  config_code: string;
  title: string;
  assessment_approach: string;
  status: string;
  created_at: string;
};
type VersionRow = {
  id: string;
  configuration_id: string;
  version_number: number;
  status: string;
  definition_json: Record<string, unknown>;
  review_notes: string;
  submitted_by: string | null;
  created_at: string;
};

const STARTER_DEFINITION = {
  schema_version: 1,
  config_id: 'draft',
  config_version: 1,
  title: 'Draft grading configuration',
  assessment_approach: 'numerical',
  is_synthetic_preset: false,
  missing_score_policy: 'incomplete',
  rounding_mode: 'half_up',
  rounding_decimals: 0,
  passing_threshold: null,
  components: [],
  conversion_scale: [],
  computation: { method: 'weighted_components', rounding: 'none' },
  notes: 'Draft only. Define and review every component, weight, and computation rule before approval.',
};

export function ProductionGradingConfigurationsPage() {
  const { activeMembership, profile, hasPermission } = useAuth();
  const schoolId = activeMembership?.school_id ?? null;
  const canDraft = hasPermission('grading.draft');
  const canReview = hasPermission('grading.approve');
  const [configs, setConfigs] = useState<ConfigRow[]>([]);
  const [templateRecords, setTemplateRecords] = useState<SavedTemplateRecord[]>([]);
  const [templateVersions, setTemplateVersions] = useState<SavedTemplateVersionRecord[]>([]);
  const [selectedTemplateVersionId, setSelectedTemplateVersionId] = useState('');
  const [sourceTemplateVersionId, setSourceTemplateVersionId] = useState<string | null>(null);
  const [versions, setVersions] = useState<VersionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [approach, setApproach] = useState('numerical');
  const [definition, setDefinition] = useState(JSON.stringify(STARTER_DEFINITION, null, 2));
  const parsedDefinitionForEditor = (() => {
    try {
      const parsed: unknown = JSON.parse(definition);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
    } catch { /* JSON editor displays its own validation message on save. */ }
    return null;
  })();
  const editableComponents = Array.isArray(parsedDefinitionForEditor?.components)
    ? parsedDefinitionForEditor.components as GradingComponent[]
    : [];
  const updateDefinitionField = (field: string, value: unknown) => {
    if (!parsedDefinitionForEditor) return;
    setDefinition(JSON.stringify({ ...parsedDefinitionForEditor, [field]: value }, null, 2));
  };
  const updateComponent = (index: number, field: keyof GradingComponent, value: unknown) => {
    const next = [...editableComponents];
    next[index] = { ...next[index], [field]: value };
    updateDefinitionField('components', next);
  };
  const removeComponent = (index: number) => {
    updateDefinitionField('components', editableComponents.filter((_, i) => i !== index));
  };
  const addComponent = () => {
    updateDefinitionField('components', [
      ...editableComponents,
      { key: `manual_component_${editableComponents.length + 1}`, label: 'New grading component', assessment_mode: 'numerical', max_score: null, weight_percent: 0, manually_reviewed: true },
    ]);
  };
  const definedWeights = editableComponents
    .map((component) => component.weight_percent)
    .filter((weight): weight is number => typeof weight === 'number' && Number.isFinite(weight));
  const totalDefinedWeight = definedWeights.reduce((sum, weight) => sum + weight, 0);


  const load = useCallback(async () => {
    if (!supabase || !schoolId) {
      setConfigs([]);
      setVersions([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const templateResult = await fetchSchoolTemplates(schoolId);
    if (templateResult.ok && templateResult.data) {
      setTemplateRecords(templateResult.data.templates);
      setTemplateVersions(templateResult.data.versions);
    } else {
      setTemplateRecords([]);
      setTemplateVersions([]);
    }
    const { data: configData, error: configError } = await supabase
      .from('grading_configurations')
      .select('id, config_code, title, assessment_approach, status, created_at')
      .eq('school_id', schoolId)
      .order('created_at', { ascending: false });
    if (configError) {
      setError('Could not load grading configurations. Check migration 0008 and your grading permissions.');
      setConfigs([]);
      setVersions([]);
      setLoading(false);
      return;
    }
    const rows = (configData ?? []) as ConfigRow[];
    setConfigs(rows);
    if (rows.length) {
      const { data: versionData, error: versionError } = await supabase
        .from('grading_configuration_versions')
        .select('id, configuration_id, version_number, status, definition_json, review_notes, submitted_by, created_at')
        .eq('school_id', schoolId)
        .in('configuration_id', rows.map((row) => row.id))
        .order('version_number', { ascending: false });
      if (versionError) {
        setError('Configurations loaded, but their versions could not be read.');
        setVersions([]);
      } else {
        setError(null);
        setVersions((versionData ?? []) as VersionRow[]);
      }
    } else {
      setError(null);
      setVersions([]);
    }
    setLoading(false);
  }, [schoolId]);

  useEffect(() => { void load(); }, [load]);

  const createDraft = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase || !schoolId || !profile || !canDraft) return;
    let parsed: Record<string, unknown>;
    try {
      const candidate: unknown = JSON.parse(definition);
      if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
        throw new Error('The definition must be a JSON object.');
      }
      parsed = candidate as Record<string, unknown>;
    } catch {
      setError('The grading definition is not valid JSON. Correct it before saving.');
      return;
    }

    const components = Array.isArray(parsed.components) ? parsed.components as GradingComponent[] : [];
    for (const [index, component] of components.entries()) {
      if (typeof component.label !== 'string' || !component.label.trim()) {
        setError(`Component ${index + 1} needs a label.`);
        return;
      }
      if (component.max_score !== null && component.max_score !== undefined
        && (typeof component.max_score !== 'number' || !Number.isFinite(component.max_score) || component.max_score <= 0)) {
        setError(`Component ${index + 1} maximum score must be a positive number.`);
        return;
      }
      if (component.weight_percent !== null && component.weight_percent !== undefined
        && (typeof component.weight_percent !== 'number' || !Number.isFinite(component.weight_percent) || component.weight_percent < 0 || component.weight_percent > 100)) {
        setError(`Component ${index + 1} weight must be between 0 and 100 percent.`);
        return;
      }
    }
    if (components.length === 0) {
      setError('Add at least one grading component before saving a configuration.');
      return;
    }
    const componentKeys = new Set<string>();
    for (const [index, component] of components.entries()) {
      if (typeof component.key !== 'string' || !component.key.trim() || componentKeys.has(component.key)) {
        setError(`Component ${index + 1} needs a unique, non-empty key.`);
        return;
      }
      componentKeys.add(component.key);
      if (!['numerical', 'descriptive', 'rubric', 'competency'].includes(String(component.assessment_mode))) {
        setError(`Component ${index + 1} needs a supported assessment mode.`);
        return;
      }
    }
    if (approach !== 'hybrid' && components.some((item) => item.assessment_mode !== approach)) {
      setError(`The ${approach} assessment approach must use ${approach} components only. Choose Hybrid for mixed component modes.`);
      return;
    }
    const numericComponents = components.filter((item) => item.assessment_mode === 'numerical' || item.assessment_mode === 'rubric');
    const weights = numericComponents.map((item) => item.weight_percent);
    if (numericComponents.length > 0 && (weights.some((weight) => typeof weight !== 'number')
      || Math.abs((weights as number[]).reduce((sum, value) => sum + value, 0) - 100) > 0.01)) {
      setError('Numerical and rubric component weights must be defined and total exactly 100%.');
      return;
    }
    if (components.some((item) => item.assessment_mode === 'numerical'
      && (typeof item.max_score !== 'number' || item.max_score <= 0))) {
      setError('Every numerical component needs a positive maximum score.');
      return;
    }
    if (components.some((item) => item.assessment_mode === 'rubric'
      && (!Array.isArray(item.rubric_levels) || item.rubric_levels.length === 0))) {
      setError('Every rubric component needs rubric levels with point values. Define them in the advanced JSON editor.');
      return;
    }
    const computation = parsed.computation && typeof parsed.computation === 'object'
      ? parsed.computation as Record<string, unknown> : {};
    const supportedMethods = ['weighted_components', 'competency_mastery', 'descriptive_only'];
    if (!supportedMethods.includes(String(computation.method))) {
      setError('Choose a supported computation method before saving: weighted components, competency evidence, or descriptive evidence.');
      return;
    }
    if (computation.method === 'weighted_components' && numericComponents.length === 0) {
      setError('Weighted components requires at least one numerical or rubric component.');
      return;
    }
    if (computation.method === 'competency_mastery' && components.some((item) => item.assessment_mode !== 'competency')) {
      setError('Competency mastery configurations may contain competency components only.');
      return;
    }
    if (computation.method === 'descriptive_only' && components.some((item) => item.assessment_mode !== 'descriptive')) {
      setError('Descriptive-only configurations may contain descriptive components only.');
      return;
    }
    const roundingRules: Record<string, { mode: string; decimals: number }> = {
      none: { mode: 'none', decimals: 0 },
      nearest_integer: { mode: 'half_up', decimals: 0 },
      one_decimal: { mode: 'half_up', decimals: 1 },
      two_decimals: { mode: 'half_up', decimals: 2 },
    };
    const selectedRounding = roundingRules[String(computation.rounding)];
    if (!selectedRounding) {
      setError('Choose an explicit supported rounding rule before saving this grading configuration.');
      return;
    }
    parsed = {
      ...parsed,
      config_id: code.trim().toUpperCase(),
      config_version: 1,
      title: title.trim(),
      assessment_approach: approach,
      is_synthetic_preset: false,
      missing_score_policy: parsed.missing_score_policy ?? 'incomplete',
      rounding_mode: selectedRounding.mode,
      rounding_decimals: selectedRounding.decimals,
      passing_threshold: parsed.passing_threshold ?? null,
      conversion_scale: Array.isArray(parsed.conversion_scale) ? parsed.conversion_scale : [],
    };
    setSaving(true);
    setError(null);
    setNotice(null);
    const { data: config, error: configError } = await supabase
      .from('grading_configurations')
      .insert({
        school_id: schoolId,
        config_code: code.trim().toUpperCase(),
        title: title.trim(),
        assessment_approach: approach,
        created_by: profile.id,
        source_template_version_id: sourceTemplateVersionId,
      })
      .select('id')
      .single();
    if (configError || !config) {
      setSaving(false);
      setError('Could not create the grading configuration. Check its code and your grading.draft permission.');
      return;
    }
    const { error: versionError } = await supabase
      .from('grading_configuration_versions')
      .insert({
        school_id: schoolId,
        configuration_id: config.id,
        version_number: 1,
        status: 'draft',
        definition_json: parsed,
        submitted_by: profile.id,
      });
    setSaving(false);
    if (versionError) {
      setError('The configuration series was created, but version 1 could not be saved. Contact an administrator before retrying with the same code.');
      await load();
      return;
    }
    setCode('');
    setTitle('');
    setDefinition(JSON.stringify(STARTER_DEFINITION, null, 2));
    setSourceTemplateVersionId(null);
    setNotice('Draft version 1 saved. It is not approved, published, or assignable to a class offering.');
    await load();
  };


  const generateDraftFromTemplate = async () => {
    if (!schoolId || !selectedTemplateVersionId || !canDraft) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    const selectedVersion = templateVersions.find((item) => item.id === selectedTemplateVersionId);
    const selectedTemplate = selectedVersion ? templateRecords.find((item) => item.id === selectedVersion.template_id) : null;
    if (!selectedVersion || !selectedTemplate || selectedVersion.inspection_status !== 'inspected' || selectedVersion.macro_detected) {
      setSaving(false);
      setError('Choose a successfully inspected, macro-free stored template version.');
      return;
    }
    const result = await fetchTemplateMappings(schoolId, selectedVersion.id);
    if (!result.ok || !result.data || result.data.length === 0) {
      setSaving(false);
      setError(result.error ?? 'No reviewed column mappings are saved for this template version yet.');
      return;
    }
    const unresolved = result.data.filter((row) => row.mapped_field === 'unknown');
    if (unresolved.length > 0) {
      setSaving(false);
      setError(`${unresolved.length} column(s) are still marked Needs Review. Resolve them or explicitly mark them Ignored before generating a draft.`);
      return;
    }
    const componentTargets = new Set(['written_work', 'performance_task', 'period_exam', 'rubric_criterion', 'competency_code', 'descriptive_note']);
    const components = result.data.filter((row) => componentTargets.has(row.mapped_field)).map((row) => ({
      key: `${row.sheet_name}!${row.column_letter}${row.row_number}`,
      label: row.component_label?.trim() || row.detected_header || row.mapped_field,
      assessment_mode: row.mapped_field === 'rubric_criterion' ? 'rubric'
        : row.mapped_field === 'competency_code' ? 'competency'
        : row.mapped_field === 'descriptive_note' ? 'descriptive' : 'numerical',
      source: { sheet_name: row.sheet_name, header_cell: `${row.column_letter}${row.row_number}`, detected_header: row.detected_header },
      max_score: row.max_score,
      weight_percent: row.weight_percent,
      confidence_score: row.confidence_score,
      manually_reviewed: row.is_manual_override,
      warning: row.warning_note,
    }));
    if (components.length === 0) {
      setSaving(false);
      setError('No grading components were mapped. At least one component column is required; learner identifiers and computed outputs are not grading components.');
      return;
    }
    const proposedDefinition = {
      schema_version: 1,
      config_id: 'template-proposal',
      config_version: 1,
      title: `${selectedTemplate.title} — Proposed Grading Configuration`,
      is_synthetic_preset: false,
      missing_score_policy: 'incomplete',
      rounding_mode: 'half_up',
      rounding_decimals: 0,
      passing_threshold: null,
      conversion_scale: [],
      generation: {
        method: 'template_mapping_import',
        status: 'draft_requires_human_review',
        source_template_version_id: selectedVersion.id,
        source_filename: selectedVersion.original_filename,
        source_sha256: selectedVersion.sha256_checksum,
        generated_at: new Date().toISOString(),
      },
      assessment_approach: selectedTemplate.assessment_approach,
      components,
      computation: {
        method: components.some((component) => component.assessment_mode === 'numerical' || component.assessment_mode === 'rubric')
          ? 'weighted_components'
          : selectedTemplate.assessment_approach === 'competency' ? 'competency_mastery' : 'descriptive_only',
        rounding: 'none',
        note: 'No spreadsheet formulas were imported or executed. Configure and approve all calculation rules separately.',
      },
      safety: { formulas_executed: false, macros_executed: false, computed_spreadsheet_outputs_imported: false },
      review_checklist: [
        'Confirm every component and its assessment approach.',
        'Set and verify maximum scores and component weights.',
        'Define conversion, rounding, and computation rules.',
        'Check alignment with the applicable school and DepEd grading policy.',
      ],
      notes: 'Automatically assembled from saved human-reviewed column mappings. This is a proposal only; it is not approved, published, or assignable.',
    };
    setCode(`TPL-${selectedTemplate.template_code}`.slice(0, 60));
    setTitle(`${selectedTemplate.title} — Proposed Grading Configuration`.slice(0, 140));
    setApproach(selectedTemplate.assessment_approach);
    setDefinition(JSON.stringify(proposedDefinition, null, 2));
    setSourceTemplateVersionId(selectedVersion.id);
    setSaving(false);
    setNotice(`Loaded ${components.length} proposed component(s) from ${selectedTemplate.title}. Review and edit the JSON before saving the draft.`);
  };

  const submitForReview = async (version: VersionRow) => {
    if (!supabase || !schoolId || !profile || !canDraft) return;
    setSaving(true);
    setError(null);
    const { error: updateError } = await supabase
      .from('grading_configuration_versions')
      .update({ status: 'in_review', submitted_by: profile.id, submitted_at: new Date().toISOString() })
      .eq('school_id', schoolId)
      .eq('id', version.id)
      .eq('status', 'draft');
    setSaving(false);
    if (updateError) setError('Could not submit this version for review.');
    else setNotice('Version submitted. An independent reviewer must approve it before publication.');
    await load();
  };

  const decideReview = async (version: VersionRow, decision: 'approved' | 'rejected') => {
    if (!supabase || !schoolId || !profile || !canReview) return;
    if (version.submitted_by === profile.id) {
      setError('You cannot approve a grading configuration that you submitted.');
      return;
    }
    setSaving(true);
    setError(null);
    const { error: approvalError } = await supabase
      .from('grading_config_approvals')
      .insert({
        school_id: schoolId,
        config_version_id: version.id,
        approver_profile_id: profile.id,
        decision,
        remarks: decision === 'approved' ? 'Approved after review.' : 'Rejected after review.',
      });
    if (approvalError) {
      setSaving(false);
      setError('The review decision could not be recorded. It may already have been submitted by this reviewer, or the version is no longer under review.');
      return;
    }
    if (decision === 'rejected') {
      const { error: rejectError } = await supabase
        .from('grading_configuration_versions')
        .update({ status: 'rejected', review_notes: 'Rejected by an authorized reviewer.' })
        .eq('school_id', schoolId)
        .eq('id', version.id);
      if (rejectError) setError('The rejection was recorded, but the version status could not be updated.');
      else setNotice('Version rejected. It cannot be published.');
    } else {
      const { count, error: countError } = await supabase
        .from('grading_config_approvals')
        .select('id', { count: 'exact', head: true })
        .eq('school_id', schoolId)
        .eq('config_version_id', version.id)
        .eq('decision', 'approved');
      const required = activeMembership?.school.require_dual_approval ? 2 : 1;
      if (countError) {
        setError('Approval was recorded, but the approval threshold could not be checked. Refresh before proceeding.');
      } else if ((count ?? 0) >= required) {
        const { error: statusError } = await supabase
          .from('grading_configuration_versions')
          .update({ status: 'approved', review_notes: `${count} authorized approval(s) recorded.` })
          .eq('school_id', schoolId)
          .eq('id', version.id)
          .eq('status', 'in_review');
        if (statusError) setError('Approvals were recorded, but the version could not be marked approved.');
        else setNotice('Approval threshold met. The version is ready for publication.');
      } else {
        setNotice(`First approval recorded. A second independent approval is required before publication.`);
      }
    }
    setSaving(false);
    await load();
  };

  const publishVersion = async (version: VersionRow) => {
    if (!supabase || !schoolId || !profile || !canReview) return;
    setSaving(true);
    setError(null);
    const { error: publishError } = await supabase
      .from('grading_configuration_versions')
      .update({ status: 'published', published_by: profile.id })
      .eq('school_id', schoolId)
      .eq('id', version.id)
      .eq('status', 'approved');
    setSaving(false);
    if (publishError) {
      setError('Publishing was blocked. Verify the approval threshold and reviewer permission; published versions are immutable.');
    } else {
      setNotice('Configuration version published. Its definition is now immutable.');
    }
    await load();
  };

  const versionsByConfig = new Map<string, VersionRow[]>();
  for (const version of versions) {
    const list = versionsByConfig.get(version.configuration_id) ?? [];
    list.push(version);
    versionsByConfig.set(version.configuration_id, list);
  }

  return (
    <PageContainer width="default">
      <header>
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">Assessment rules</p>
        <h1 className="mt-1 text-2xl font-semibold">Grading configurations</h1>
        <p className="mt-1 text-sm text-ink-secondary">Create versioned drafts for numerical, descriptive, rubric, competency, or hybrid assessment. Configure components, score limits, weights, and computation rules. This screen does not calculate official grades.</p>
      </header>


      {canDraft && (
        <section className="space-y-3 rounded-lg border border-line bg-surface p-4">
          <h2 className="font-semibold">Generate a draft from an inspected Excel template</h2>
          <p className="text-sm text-ink-secondary">This imports only saved, human-reviewed column mappings. It does not import learner marks, execute spreadsheet formulas, or approve grading rules.</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <select value={selectedTemplateVersionId} onChange={(event) => setSelectedTemplateVersionId(event.target.value)} className="min-h-10 flex-1 rounded-md border border-line bg-canvas px-3 py-2 text-sm">
              <option value="">Choose a stored template version…</option>
              {templateVersions.filter((version) => version.inspection_status === 'inspected' && !version.macro_detected).map((version) => {
                const parent = templateRecords.find((item) => item.id === version.template_id);
                return <option key={version.id} value={version.id}>{parent?.title ?? 'Template'} · v{version.version_number} · {version.original_filename}</option>;
              })}
            </select>
            <button type="button" disabled={saving || !selectedTemplateVersionId} onClick={() => void generateDraftFromTemplate()} className="rounded-md bg-navy px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
              {saving ? 'Preparing…' : 'Generate proposed draft'}
            </button>
          </div>
        </section>
      )}

      {canDraft && (
        <form onSubmit={(event) => void createDraft(event)} className="space-y-3 rounded-lg border border-line bg-surface p-4">
          <h2 className="font-semibold">Create configuration draft</h2>
          {sourceTemplateVersionId && <p className="text-xs text-ink-secondary">Source template version linked. Generated settings remain a proposal until independently reviewed and approved.</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-medium">Configuration code
              <input required minLength={2} maxLength={60} value={code} onChange={(e) => setCode(e.target.value)} className="mt-1 block w-full rounded-md border border-line bg-canvas px-3 py-2" placeholder="e.g. JHS-NUMERIC-2026" />
            </label>
            <label className="text-sm font-medium">Assessment approach
              <select value={approach} onChange={(e) => { setApproach(e.target.value); updateDefinitionField('assessment_approach', e.target.value); }} className="mt-1 block w-full rounded-md border border-line bg-canvas px-3 py-2">
                <option value="numerical">Numerical</option>
                <option value="descriptive">Descriptive</option>
                <option value="rubric">Rubric-based</option>
                <option value="competency">Competency-based</option>
                <option value="hybrid">Hybrid</option>
              </select>
            </label>
          </div>
          <label className="block text-sm font-medium">Title
            <input required minLength={3} maxLength={140} value={title} onChange={(e) => setTitle(e.target.value)} className="mt-1 block w-full rounded-md border border-line bg-canvas px-3 py-2" placeholder="Quarterly numerical grading framework" />
          </label>

          {parsedDefinitionForEditor && (
            <section className="space-y-3 rounded-md border border-line p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-semibold">Grading component editor</h3>
                  <p className="text-xs text-ink-secondary">Set component names, score limits, and weights. Leave weights blank until the full scheme is known.</p>
                </div>
                <button type="button" onClick={addComponent} className="rounded-md border border-line px-3 py-2 text-xs font-semibold">Add component</button>
              </div>
              {editableComponents.length === 0 ? (
                <p className="rounded-md bg-canvas p-3 text-sm text-ink-secondary">No components yet. Add one manually or generate a proposal from a reviewed template.</p>
              ) : editableComponents.map((component, index) => (
                <div key={String(component.key ?? index)} className="grid gap-2 rounded-md bg-canvas p-3 sm:grid-cols-12">
                  <label className="text-xs font-medium sm:col-span-5">Component name
                    <input value={String(component.label ?? '')} onChange={(event) => updateComponent(index, 'label', event.target.value)} className="mt-1 block w-full rounded border border-line bg-surface px-2 py-2 text-sm" />
                  </label>
                  <label className="text-xs font-medium sm:col-span-3">Assessment mode
                    <select value={String(component.assessment_mode ?? 'numerical')} onChange={(event) => updateComponent(index, 'assessment_mode', event.target.value)} className="mt-1 block w-full rounded border border-line bg-surface px-2 py-2 text-sm">
                      <option value="numerical">Numerical</option>
                      <option value="rubric">Rubric</option>
                      <option value="competency">Competency</option>
                      <option value="descriptive">Descriptive</option>
                    </select>
                  </label>
                  <label className="text-xs font-medium sm:col-span-2">Maximum score
                    <input type="number" min="0.01" step="0.01" value={component.max_score ?? ''} onChange={(event) => updateComponent(index, 'max_score', event.target.value === '' ? null : Number(event.target.value))} className="mt-1 block w-full rounded border border-line bg-surface px-2 py-2 text-sm" placeholder="e.g. 20" />
                  </label>
                  <label className="text-xs font-medium sm:col-span-1">Weight %
                    <input type="number" min="0" max="100" step="0.01" value={component.weight_percent ?? ''} onChange={(event) => updateComponent(index, 'weight_percent', event.target.value === '' ? null : Number(event.target.value))} className="mt-1 block w-full rounded border border-line bg-surface px-2 py-2 text-sm" placeholder="%" />
                  </label>
                  <div className="flex items-end sm:col-span-1">
                    <button type="button" onClick={() => removeComponent(index)} className="w-full rounded border border-line px-2 py-2 text-xs">Remove</button>
                  </div>
                </div>
              ))}
              {definedWeights.length > 0 && (
                <p className={Math.abs(totalDefinedWeight - 100) <= 0.01 ? 'text-xs text-green-700' : 'text-xs text-amber-700'}>
                  Defined weights total: {totalDefinedWeight.toFixed(2)}% {Math.abs(totalDefinedWeight - 100) <= 0.01 ? '— complete' : '— must total 100% before saving'}
                </p>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm font-medium">Computation method
                  <select value={String((parsedDefinitionForEditor.computation as Record<string, unknown> | undefined)?.method ?? 'review_required')} onChange={(event) => updateDefinitionField('computation', { ...(parsedDefinitionForEditor.computation as Record<string, unknown> ?? {}), method: event.target.value })} className="mt-1 block w-full rounded-md border border-line bg-canvas px-3 py-2">
                    <option value="review_required">Not configured — review required</option>
                    <option value="weighted_components">Weighted numerical / rubric components</option>
                    <option value="competency_mastery">Competency evidence only</option>
                    <option value="descriptive_only">Descriptive evidence only</option>
                  </select>
                </label>
                <label className="text-sm font-medium">Rounding rule
                  <select value={String((parsedDefinitionForEditor.computation as Record<string, unknown> | undefined)?.rounding ?? 'not_configured')} onChange={(event) => updateDefinitionField('computation', { ...(parsedDefinitionForEditor.computation as Record<string, unknown> ?? {}), rounding: event.target.value })} className="mt-1 block w-full rounded-md border border-line bg-canvas px-3 py-2">
                    <option value="none">No rounding</option>
                    <option value="nearest_integer">Nearest integer</option>
                    <option value="one_decimal">One decimal place</option>
                    <option value="two_decimals">Two decimal places</option>
                  </select>
                </label>
              </div>
              <details>
                <summary className="cursor-pointer text-xs font-medium text-navy">Advanced JSON definition</summary>
                <textarea required rows={12} spellCheck={false} value={definition} onChange={(event) => setDefinition(event.target.value)} className="mt-2 block w-full rounded-md border border-line bg-canvas px-3 py-2 font-mono text-xs" />
              </details>
            </section>
          )}

          <p className="text-xs text-ink-secondary">Do not enter real learner data. No Excel formulas or macros are executed. Every grading rule must be reviewed and approved before official use.</p>
          <button type="submit" disabled={saving} className="rounded-md bg-navy px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? 'Saving…' : 'Save draft version 1'}</button>
        </form>
      )}

      {error && <p role="alert" className="rounded-md border border-red-300 p-3 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="rounded-md border border-line p-3 text-sm">{notice}</p>}
      {loading ? <p className="text-sm text-ink-secondary">Loading configurations…</p> : configs.length === 0 ? <p className="rounded-lg border border-line p-4 text-sm text-ink-secondary">No grading configurations are available for this school.</p> : (
        <section className="space-y-4">
          {configs.map((config) => (
            <article key={config.id} className="rounded-lg border border-line bg-surface p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-mono text-xs text-ink-secondary">{config.config_code} · {config.assessment_approach}</p>
                  <h2 className="mt-1 font-semibold">{config.title}</h2>
                </div>
                <span className="rounded-full border border-line px-2 py-1 text-xs capitalize">{config.status}</span>
              </div>
              <div className="mt-3 space-y-2">
                {(versionsByConfig.get(config.id) ?? []).map((version) => (
                  <div key={version.id} className="rounded-md border border-line p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-medium">Version {version.version_number}</p>
                      <span className="text-xs capitalize text-ink-secondary">{version.status.replace('_', ' ')}</span>
                    </div>
                    {version.review_notes && <p className="mt-1 text-sm text-ink-secondary">{version.review_notes}</p>}
                    <div className="mt-3 flex flex-wrap gap-2">
                      {canDraft && version.status === 'draft' && <button type="button" disabled={saving} onClick={() => void submitForReview(version)} className="rounded-md border border-line px-3 py-1.5 text-xs font-medium disabled:opacity-50">Submit for review</button>}
                      {canReview && version.status === 'in_review' && version.submitted_by !== profile?.id && <>
                        <button type="button" disabled={saving} onClick={() => void decideReview(version, 'approved')} className="rounded-md border border-line px-3 py-1.5 text-xs font-medium disabled:opacity-50">Approve</button>
                        <button type="button" disabled={saving} onClick={() => void decideReview(version, 'rejected')} className="rounded-md border border-line px-3 py-1.5 text-xs font-medium disabled:opacity-50">Reject</button>
                      </>}
                      {canReview && version.status === 'approved' && <button type="button" disabled={saving} onClick={() => void publishVersion(version)} className="rounded-md bg-navy px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">Publish version</button>}
                    </div>
                    <details className="mt-2">
                      <summary className="cursor-pointer text-xs font-medium text-navy">Inspect stored definition</summary>
                      <pre className="mt-2 overflow-x-auto rounded bg-canvas p-3 text-xs">{JSON.stringify(version.definition_json, null, 2)}</pre>
                    </details>
                  </div>
                ))}
              </div>
            </article>
          ))}
        </section>
      )}

    </PageContainer>
  );
}
