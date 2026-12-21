import { supabase } from '../../lib/supabase';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { StoredGradeSnapshot } from '../../pages/GradebookPage';
import type { SchoolReportFormat, SchoolSettings } from '../school/schoolTypes';

export interface ReportSheetData {
  name: string;
  headers: string[];
  rows: Array<Array<string | number | null>>;
}

export type ReportKind =
  | 'initial_grading'
  | 'grading_sheet'
  | 'summary'
  | 'consolidated';

function slugifyFilename(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'educore-report'
  );
}

function getNumeric(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function detectImageFormat(dataUrl: string): 'PNG' | 'JPEG' | 'WEBP' {
  if (dataUrl.startsWith('data:image/jpeg') || dataUrl.startsWith('data:image/jpg')) {
    return 'JPEG';
  }
  if (dataUrl.startsWith('data:image/webp')) {
    return 'WEBP';
  }
  return 'PNG';
}

function formatStatusLabel(status: StoredGradeSnapshot['result_status']): string {
  if (status === 'finalized') return 'Finalized';
  if (status === 'revised') return 'Revised';
  return 'Draft';
}

function computeSummaryStats(items: StoredGradeSnapshot[]) {
  const numericGrades = items
    .map((s) => getNumeric(s.result.final_numeric_grade))
    .filter((v): v is number => v !== null);
  const average =
    numericGrades.length > 0
      ? Math.round((numericGrades.reduce((a, b) => a + b, 0) / numericGrades.length) * 100) / 100
      : null;
  const highest = numericGrades.length > 0 ? Math.max(...numericGrades) : null;
  const lowest = numericGrades.length > 0 ? Math.min(...numericGrades) : null;
  const finalized = items.filter((s) => s.result_status !== 'draft').length;
  const drafts = items.length - finalized;
  return { count: items.length, average, highest, lowest, finalized, drafts };
}

export function buildSheetsForReport(
  kind: ReportKind,
  snapshots: StoredGradeSnapshot[],
): { defaultTitle: string; sheets: ReportSheetData[]; summaryNote: string } {
  const stats = computeSummaryStats(snapshots);

  if (kind === 'initial_grading') {
    const rows = snapshots.map((s, idx) => [
      idx + 1,
      s.student_number,
      s.student_label,
      s.offering_label,
      s.result.raw_weighted_score ?? '—',
      s.result.final_numeric_grade ?? '—',
      s.result.final_descriptor || s.result.status,
      formatStatusLabel(s.result_status),
    ]);
    return {
      defaultTitle: 'Initial Grading Report',
      summaryNote: `Records: ${stats.count} · Class Average: ${stats.average ?? '—'} · Highest: ${stats.highest ?? '—'} · Lowest: ${stats.lowest ?? '—'}`,
      sheets: [
        {
          name: 'Initial Grading',
          headers: [
            '#',
            'Learner No.',
            'Learner Name',
            'Subject / Section',
            'Initial Score',
            'Final Grade',
            'Remarks / Descriptor',
            'Status',
          ],
          rows,
        },
      ],
    };
  }

  if (kind === 'grading_sheet') {
    const rows = snapshots.map((s, idx) => [
      idx + 1,
      s.student_number,
      s.student_label,
      s.offering_label,
      s.config_title,
      `v${s.config_version}`,
      s.result.raw_weighted_score ?? '—',
      s.result.final_numeric_grade ?? '—',
      s.result.final_descriptor || s.result.status,
      formatStatusLabel(s.result_status),
    ]);
    return {
      defaultTitle: 'Class Grading Sheet',
      summaryNote: `Finalized: ${stats.finalized} · Drafts: ${stats.drafts} · Average: ${stats.average ?? '—'}`,
      sheets: [
        {
          name: 'Grading Sheet',
          headers: [
            '#',
            'Learner No.',
            'Learner Name',
            'Subject / Section',
            'Grading Setup',
            'Version',
            'Raw Weighted',
            'Final Grade',
            'Descriptor',
            'Status',
          ],
          rows,
        },
      ],
    };
  }

  if (kind === 'summary') {
    const byOffering = new Map<string, StoredGradeSnapshot[]>();
    for (const snap of snapshots) {
      const key = snap.offering_label || 'Unassigned Subject';
      const list = byOffering.get(key) ?? [];
      list.push(snap);
      byOffering.set(key, list);
    }
    const rows = Array.from(byOffering.entries()).map(([offering, list]) => {
      const group = computeSummaryStats(list);
      return [
        offering,
        group.count,
        group.finalized,
        group.drafts,
        group.average ?? '—',
        group.highest ?? '—',
        group.lowest ?? '—',
      ];
    });
    return {
      defaultTitle: 'Grading Summary Report',
      summaryNote: `Subjects Covered: ${byOffering.size} · Total Records: ${stats.count} · Overall Average: ${stats.average ?? '—'}`,
      sheets: [
        {
          name: 'Summary',
          headers: [
            'Subject / Section',
            'Learners',
            'Finalized',
            'Drafts',
            'Average',
            'Highest',
            'Lowest',
          ],
          rows,
        },
      ],
    };
  }

  // Consolidated matrix: learners as rows, subjects/offerings as columns.
  const offerings = Array.from(
    new Set(snapshots.map((s) => s.offering_label || 'Unassigned Subject')),
  );
  const learners = new Map<
    string,
    { number: string; label: string; grades: Map<string, number | string> }
  >();

  for (const snap of snapshots) {
    const key = snap.student_number || snap.student_label;
    const entry = learners.get(key) ?? {
      number: snap.student_number,
      label: snap.student_label,
      grades: new Map<string, number | string>(),
    };
    const offering = snap.offering_label || 'Unassigned Subject';
    const val =
      snap.result.final_numeric_grade !== null
        ? snap.result.final_numeric_grade
        : snap.result.final_descriptor || snap.result.status;
    entry.grades.set(offering, val);
    learners.set(key, entry);
  }

  const matrixRows = Array.from(learners.values()).map((learner) => {
    const numericValues: number[] = [];
    const cols: Array<string | number> = offerings.map((off) => {
      const v = learner.grades.get(off);
      if (typeof v === 'number' && Number.isFinite(v)) numericValues.push(v);
      return v ?? '—';
    });
    const generalAvg =
      numericValues.length > 0
        ? Math.round((numericValues.reduce((a, b) => a + b, 0) / numericValues.length) * 100) / 100
        : '—';
    return [learner.number, learner.label, ...cols, generalAvg];
  });

  const detailRows = snapshots.map((s) => [
    s.student_number,
    s.student_label,
    s.offering_label,
    s.result.raw_weighted_score ?? '—',
    s.result.final_numeric_grade ?? '—',
    s.result.final_descriptor || s.result.status,
    formatStatusLabel(s.result_status),
    new Date(s.saved_at).toLocaleDateString(),
  ]);

  return {
    defaultTitle: 'Consolidated Grading Report',
    summaryNote: `Learners: ${learners.size} · Subjects: ${offerings.length} · Overall Average: ${stats.average ?? '—'}`,
    sheets: [
      {
        name: 'Consolidated Matrix',
        headers: ['Learner No.', 'Learner Name', ...offerings, 'General Average'],
        rows: matrixRows,
      },
      {
        name: 'Subject Details',
        headers: [
          'Learner No.',
          'Learner Name',
          'Subject / Section',
          'Raw Weighted',
          'Final Grade',
          'Descriptor',
          'Status',
          'Saved Date',
        ],
        rows: detailRows,
      },
    ],
  };
}

export function downloadReportPdf(options: {
  kind: ReportKind;
  settings: SchoolSettings;
  brandDomain: string;
  snapshots: StoredGradeSnapshot[];
  preparedByName?: string;
  subjectFilterLabel?: string;
}) {
  const { kind, settings, brandDomain, snapshots, preparedByName, subjectFilterLabel } = options;
  const fmt: SchoolReportFormat = settings.reportFormat;
  const built = buildSheetsForReport(kind, snapshots);
  const title =
    kind === 'initial_grading' && fmt.reportTitle.trim()
      ? fmt.reportTitle.trim()
      : built.defaultTitle;

  const doc = new jsPDF({
    orientation: kind === 'consolidated' || kind === 'grading_sheet' ? 'landscape' : 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 40;
  let cursorY = 38;

  // Optional school logo uploaded via Admin Studio.
  if (fmt.logoDataUrl) {
    try {
      const imgFormat = detectImageFormat(fmt.logoDataUrl);
      doc.addImage(fmt.logoDataUrl, imgFormat, marginX, cursorY - 6, 48, 48);
    } catch {
      // Ignore unreadable logo data URLs gracefully so PDF generation still succeeds.
    }
  }

  // Official school header lines (configurable by admin).
  doc.setTextColor(71, 85, 105);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  if (fmt.headerLine1.trim()) {
    doc.text(fmt.headerLine1.trim(), pageWidth / 2, cursorY, { align: 'center' });
    cursorY += 12;
  }

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  if (fmt.headerLine2.trim()) {
    doc.text(fmt.headerLine2.trim(), pageWidth / 2, cursorY, { align: 'center' });
    cursorY += 12;
  }

  doc.setTextColor(71, 85, 105);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  if (fmt.divisionLine.trim()) {
    doc.text(fmt.divisionLine.trim(), pageWidth / 2, cursorY, { align: 'center' });
    cursorY += 13;
  }

  doc.setTextColor(15, 37, 64);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  const schoolHeading = fmt.schoolIdCode.trim()
    ? `${settings.schoolName} (School ID: ${fmt.schoolIdCode.trim()})`
    : settings.schoolName;
  doc.text(schoolHeading, pageWidth / 2, cursorY, { align: 'center' });
  cursorY += 18;

  doc.setDrawColor(15, 37, 64);
  doc.setLineWidth(1);
  doc.line(marginX, cursorY, pageWidth - marginX, cursorY);
  cursorY += 18;

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(title.toUpperCase(), pageWidth / 2, cursorY, { align: 'center' });
  cursorY += 14;

  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const metaItems = [
    settings.activeSchoolYear,
    settings.activePeriod,
    subjectFilterLabel ? `Scope: ${subjectFilterLabel}` : 'Scope: All Saved Records',
    `Generated: ${new Date().toLocaleDateString()}`,
    brandDomain,
  ].filter(Boolean);
  doc.text(metaItems.join('  ·  '), pageWidth / 2, cursorY, { align: 'center' });
  cursorY += 16;

  // Render primary table.
  const primarySheet = built.sheets[0];
  autoTable(doc, {
    startY: cursorY,
    head: [primarySheet.headers],
    body: primarySheet.rows.map((r) => r.map((cell) => String(cell ?? ''))),
    margin: { left: marginX, right: marginX },
    styles: {
      font: 'helvetica',
      fontSize: kind === 'consolidated' ? 7.5 : 8.5,
      cellPadding: 6,
      textColor: [15, 23, 42],
      lineColor: [226, 232, 240],
      lineWidth: 0.5,
    },
    headStyles: {
      fillColor: [15, 37, 64],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
  });

  const finalY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? cursorY + 40;
  let afterTableY = finalY + 18;

  if (afterTableY > pageHeight - 130) {
    doc.addPage();
    afterTableY = 48;
  }

  // Compact summary strip.
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 37, 64);
  doc.text(built.summaryNote, marginX, afterTableY);
  afterTableY += 36;

  // Signatories block from admin report format.
  const sig1Name = fmt.signatory1Name.trim() || preparedByName?.trim() || '';
  const sig1Title = fmt.signatory1Title.trim() || 'Subject Teacher';
  const sig2Name = fmt.signatory2Name.trim();
  const sig2Title = fmt.signatory2Title.trim() || 'School Principal';

  const colWidth = 190;
  const leftX = marginX;
  const rightX = pageWidth - marginX - colWidth;

  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.75);
  doc.line(leftX, afterTableY + 16, leftX + colWidth, afterTableY + 16);
  doc.line(rightX, afterTableY + 16, rightX + colWidth, afterTableY + 16);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(15, 23, 42);
  if (sig1Name) doc.text(sig1Name, leftX + colWidth / 2, afterTableY + 12, { align: 'center' });
  if (sig2Name) doc.text(sig2Name, rightX + colWidth / 2, afterTableY + 12, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(sig1Title, leftX + colWidth / 2, afterTableY + 29, { align: 'center' });
  doc.text(sig2Title, rightX + colWidth / 2, afterTableY + 29, { align: 'center' });

  // Footer note on every page.
  const totalPages = doc.getNumberOfPages();
  const footerText =
    fmt.footerNote.trim() || `Generated by ${brandDomain} · Verify official figures before distribution.`;
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(footerText, marginX, pageHeight - 22);
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, pageHeight - 22, {
      align: 'right',
    });
  }

  const filename = `${slugifyFilename(settings.schoolSlug)}-${slugifyFilename(title)}.pdf`;
  doc.save(filename);
}

export async function downloadReportXlsx(options: {
  kind: Exclude<ReportKind, 'initial_grading'> | 'initial_grading';
  settings: SchoolSettings;
  brandDomain: string;
  snapshots: StoredGradeSnapshot[];
  schoolId?: string;
}): Promise<void> {
  const { kind, settings, brandDomain, snapshots, schoolId } = options;
  const built = buildSheetsForReport(kind, snapshots);
  const title =
    kind === 'initial_grading' && settings.reportFormat.reportTitle.trim()
      ? settings.reportFormat.reportTitle.trim()
      : built.defaultTitle;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'EduCore',
  };
  if (schoolId && supabase) {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token;
    if (sessionError || !accessToken) {
      throw new Error('Sign in with an active school account before exporting this report.');
    }
    headers.Authorization = `Bearer ${accessToken}`;
    headers['X-EduCore-School-Id'] = schoolId;
  }

  const response = await fetch('/api/reports/xlsx', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      filename: `${slugifyFilename(settings.schoolSlug)}-${slugifyFilename(title)}`,
      reportTitle: title,
      schoolName: settings.schoolName,
      brandDomain,
      periodLabel: settings.activePeriod,
      schoolYear: settings.activeSchoolYear,
      reportFormat: {
        headerLine1: settings.reportFormat.headerLine1,
        headerLine2: settings.reportFormat.headerLine2,
        divisionLine: settings.reportFormat.divisionLine,
        schoolIdCode: settings.reportFormat.schoolIdCode,
        reportTitle: title,
        signatory1Name: settings.reportFormat.signatory1Name,
        signatory1Title: settings.reportFormat.signatory1Title,
        signatory2Name: settings.reportFormat.signatory2Name,
        signatory2Title: settings.reportFormat.signatory2Title,
        footerNote: settings.reportFormat.footerNote,
      },
      sheets: built.sheets,
    }),
  });

  if (!response.ok) {
    let message = 'Could not generate Excel workbook.';
    try {
      const data = (await response.json()) as { error?: string };
      if (data?.error) message = data.error;
    } catch {
      // Keep default error message
    }
    throw new Error(message);
  }

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${slugifyFilename(settings.schoolSlug)}-${slugifyFilename(title)}.xlsx`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
