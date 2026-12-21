import type { EcrTemplateAssignment } from './ecrTemplateTypes';

export const ECR_TEMPLATES_STORAGE_KEY = 'educore_ecr_templates_v1';
export const MAX_INLINE_XLSX_BYTES = 1.5 * 1024 * 1024; // 1.5 MB stored locally for teacher re-download

export function loadAllEcrTemplates(): EcrTemplateAssignment[] {
  try {
    const raw = window.localStorage.getItem(ECR_TEMPLATES_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as EcrTemplateAssignment[]) : [];
  } catch {
    return [];
  }
}

export function loadSchoolEcrTemplates(schoolSlug: string): EcrTemplateAssignment[] {
  return loadAllEcrTemplates()
    .filter((t) => t.schoolSlug === schoolSlug)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

function saveAllEcrTemplates(list: EcrTemplateAssignment[]): boolean {
  try {
    window.localStorage.setItem(ECR_TEMPLATES_STORAGE_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

export function upsertEcrTemplate(item: EcrTemplateAssignment): boolean {
  const all = loadAllEcrTemplates();
  const idx = all.findIndex((t) => t.id === item.id);
  const next =
    idx >= 0 ? all.map((t, i) => (i === idx ? item : t)) : [item, ...all];
  return saveAllEcrTemplates(next);
}

export function setEcrTemplateStatus(
  schoolSlug: string,
  id: string,
  status: 'active' | 'archived',
): EcrTemplateAssignment[] {
  const now = new Date().toISOString();
  const next = loadAllEcrTemplates().map((t) =>
    t.schoolSlug === schoolSlug && t.id === id
      ? { ...t, status, updatedAt: now }
      : t,
  );
  saveAllEcrTemplates(next);
  return next
    .filter((t) => t.schoolSlug === schoolSlug)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function deleteEcrTemplate(
  schoolSlug: string,
  id: string,
): EcrTemplateAssignment[] {
  const next = loadAllEcrTemplates().filter(
    (t) => !(t.schoolSlug === schoolSlug && t.id === id),
  );
  saveAllEcrTemplates(next);
  return next
    .filter((t) => t.schoolSlug === schoolSlug)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function deleteEcrTemplatesForSchool(schoolSlug: string): void {
  const next = loadAllEcrTemplates().filter((t) => t.schoolSlug !== schoolSlug);
  saveAllEcrTemplates(next);
}

export function downloadDataUrlFile(dataUrl: string, filename: string): void {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
