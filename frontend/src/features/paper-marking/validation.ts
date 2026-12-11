import { academicLabels, extractCourseCode, personalLabels } from './model';
import type { ClaimForm, FieldError, PaperRow } from './model';

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_DOCUMENTS = 10;
export const MAX_CA_PER_MODULE = 4;

export function isContinuousAssessmentExamType(examType: string): boolean {
  const normalized = examType.trim().toLowerCase();
  return (
    normalized.includes('continuous assessment') || normalized.includes('(ca)')
  );
}

export interface ModuleCaGroup {
  moduleKey: string;
  moduleLabel: string;
  rows: Array<{ row: PaperRow; index: number }>;
}

export function groupContinuousAssessmentsByModule(
  papers: readonly PaperRow[],
  fallbackCourseCode = '',
): ModuleCaGroup[] {
  const groups = new Map<string, ModuleCaGroup>();
  papers.forEach((row, index) => {
    if (!isContinuousAssessmentExamType(row.examType)) return;
    const code =
      row.courseCode.trim().toUpperCase() ||
      extractCourseCode(row.title) ||
      fallbackCourseCode.trim().toUpperCase();
    const title = row.title.trim();
    const moduleKey = code || title.toLowerCase();
    if (!moduleKey) return;
    const existing = groups.get(moduleKey);
    if (existing) {
      existing.rows.push({ row, index });
      return;
    }
    const courseTitle = row.courseTitle.trim();
    const moduleLabel =
      code && courseTitle ? `${code} — ${courseTitle}` : code || title;
    groups.set(moduleKey, {
      moduleKey,
      moduleLabel,
      rows: [{ row, index }],
    });
  });
  return Array.from(groups.values());
}

export function caLimitViolations(
  papers: readonly PaperRow[],
  fallbackCourseCode = '',
): ModuleCaGroup[] {
  return groupContinuousAssessmentsByModule(papers, fallbackCourseCode).filter(
    (group) => group.rows.length > MAX_CA_PER_MODULE,
  );
}
const allowedTypes: Record<string, readonly string[]> = {
  'application/pdf': ['pdf'],
  'image/png': ['png'],
  'image/jpeg': ['jpg', 'jpeg'],
};
export function validateFile(file: File): string | undefined {
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!allowedTypes[file.type]?.includes(extension))
    return 'Choose a PDF, PNG or JPEG file with a matching file extension.';
  if (file.size === 0) return 'Empty files cannot be selected.';
  if (file.size > MAX_FILE_BYTES) return 'Choose a file no larger than 10 MiB.';
  return undefined;
}
export function isQuantity(value: string, integer = false): boolean {
  if (!/^\d+(?:\.\d+)?$/.test(value)) return false;
  const number = Number(value);
  return (
    Number.isFinite(number) &&
    number >= 0 &&
    number <= Number.MAX_SAFE_INTEGER &&
    (!integer || Number.isSafeInteger(number))
  );
}
/** For future verified rate adapters; invalid money must never become a zero. */
export function isMoney(value: number): boolean {
  return (
    Number.isFinite(value) &&
    value >= 0 &&
    value <= Number.MAX_SAFE_INTEGER / 100 &&
    Math.abs(value * 100 - Math.round(value * 100)) < 0.000001
  );
}
export function validateStep(
  form: ClaimForm,
  step: number,
  uploadedDocumentCount = 0,
): FieldError[] {
  void uploadedDocumentCount;
  const errors: FieldError[] = [];
  const add = (field: string, message: string) =>
    errors.push({ field, message, step });
  if (step === 0) {
    for (const key of [
      'fullName',
      'designation',
      'department',
      'staffId',
    ] as const) {
      if (!form.personal[key].trim())
        add(key, `${personalLabels[key]} is required.`);
    }
  }
  if (step === 1) {
    for (const key of Object.keys(
      academicLabels,
    ) as (keyof typeof academicLabels)[]) {
      if (!form.academic[key].trim())
        add(key, `${academicLabels[key]} is required.`);
    }
    if (form.papers.length === 0) add('paper-table', 'Add at least one paper.');
    form.papers.forEach((paper, index) => {
      if (!paper.semester.trim())
        add(
          `${paper.id}-semester`,
          `Paper ${index + 1}: semester is required.`,
        );
      if (!paper.title.trim())
        add(`${paper.id}-title`, `Paper ${index + 1}: title is required.`);
      if (!paper.examType.trim())
        add(
          `${paper.id}-examType`,
          `Paper ${index + 1}: examination type is required.`,
        );
      if (
        paper.essayQuestionCount.trim() !== '' &&
        !isQuantity(paper.essayQuestionCount, true)
      )
        add(
          `${paper.id}-essayQuestionCount`,
          `Paper ${index + 1}: essay question count must be a non-negative whole number.`,
        );
      if (
        paper.mcqQuestionCount.trim() !== '' &&
        !isQuantity(paper.mcqQuestionCount, true)
      )
        add(
          `${paper.id}-mcqQuestionCount`,
          `Paper ${index + 1}: MCQ question count must be a non-negative whole number.`,
        );
      if (!isQuantity(paper.durationHours) || Number(paper.durationHours) <= 0)
        add(
          `${paper.id}-durationHours`,
          `Paper ${index + 1}: enter a positive duration in hours.`,
        );
      for (const key of [
        'settingCount',
        'moderationCount',
        'translationCount',
        'scriptCount',
        'secondMarkingCount',
      ] as const) {
        if (!isQuantity(paper[key], true))
          add(
            `${paper.id}-${key}`,
            `Paper ${index + 1}: ${quantityLabels[key]} must be a non-negative whole number.`,
          );
      }
      if (
        !isQuantity(
          paper.assessmentQuantity,
          paper.assessmentUnit === 'candidates',
        )
      )
        add(
          `${paper.id}-assessmentQuantity`,
          `Paper ${index + 1}: assessment quantity must be non-negative${paper.assessmentUnit === 'candidates' ? ' and a whole number' : ''}.`,
        );
      const hasSharedSetting = Boolean(
        paper.settingShare?.isShared &&
        isQuantity(paper.settingShare.questionsClaimed, true) &&
        Number(paper.settingShare.questionsClaimed) > 0,
      );
      if (paper.settingShare?.isShared) {
        const claimed = Number(paper.settingShare.questionsClaimed);
        const maxQuestions = paper.settingShare.totalQuestions;
        if (
          !isQuantity(paper.settingShare.questionsClaimed, true) ||
          claimed < 1 ||
          (maxQuestions > 0 && claimed > maxQuestions)
        ) {
          add(
            `${paper.id}-settingShare-questions`,
            `Paper ${index + 1}: enter a whole number of questions done by you from 1 to ${Math.max(1, maxQuestions)}.`,
          );
        } else if (paper.paperType === 'COMBINED') {
          const essayTotal = /^\d+$/.test(paper.essayQuestionCount.trim())
            ? Number(paper.essayQuestionCount.trim())
            : null;
          const mcqTotal = /^\d+$/.test(paper.mcqQuestionCount.trim())
            ? Number(paper.mcqQuestionCount.trim())
            : null;
          const essayDone =
            paper.settingShare.essayQuestionsClaimed !== undefined &&
            paper.settingShare.essayQuestionsClaimed.trim() !== ''
              ? Number(paper.settingShare.essayQuestionsClaimed.trim())
              : null;
          const mcqDone =
            paper.settingShare.mcqQuestionsClaimed !== undefined &&
            paper.settingShare.mcqQuestionsClaimed.trim() !== ''
              ? Number(paper.settingShare.mcqQuestionsClaimed.trim())
              : null;
          if (
            essayTotal !== null &&
            essayDone !== null &&
            (!Number.isSafeInteger(essayDone) ||
              essayDone < 0 ||
              essayDone > essayTotal)
          ) {
            add(
              `${paper.id}-settingShare-essay`,
              `Paper ${index + 1}: essay questions done by you must be between 0 and ${essayTotal}.`,
            );
          }
          if (
            mcqTotal !== null &&
            mcqDone !== null &&
            (!Number.isSafeInteger(mcqDone) ||
              mcqDone < 0 ||
              mcqDone > mcqTotal)
          ) {
            add(
              `${paper.id}-settingShare-mcq`,
              `Paper ${index + 1}: MCQ questions done by you must be between 0 and ${mcqTotal}.`,
            );
          }
        }
      }
      const quantities = [
        paper.settingCount,
        paper.moderationCount,
        paper.translationCount,
        paper.scriptCount,
        paper.secondMarkingCount,
        paper.assessmentQuantity,
      ];
      if (
        !hasSharedSetting &&
        quantities.every((value) => isQuantity(value)) &&
        quantities.every((value) => Number(value) === 0)
      )
        add(
          `${paper.id}-settingCount`,
          `Paper ${index + 1}: enter at least one positive claim quantity.`,
        );
    });
    for (const violation of caLimitViolations(
      form.papers,
      form.academic.courseCode,
    )) {
      const excess = violation.rows.length - MAX_CA_PER_MODULE;
      const targetRow = violation.rows[MAX_CA_PER_MODULE]!.row;
      add(
        `${targetRow.id}-examType`,
        `${violation.moduleLabel}: maximum ${MAX_CA_PER_MODULE} Continuous Assessments (CA) are allowed per module (${violation.rows.length} entered). Remove at least ${excess} CA ${excess === 1 ? 'row' : 'rows'}.`,
      );
    }
  }
  return errors;
}
export function validateReview(
  form: ClaimForm,
  uploadedDocumentCount = 0,
): FieldError[] {
  const errors = [0, 1, 2].flatMap((step) =>
    validateStep(form, step, uploadedDocumentCount),
  );
  if (form.documents.length > 0)
    errors.push({
      field: 'documents',
      message: 'Upload every selected document before submission.',
      step: 2,
    });
  if (!form.declaration)
    errors.push({
      field: 'declaration',
      message:
        'Accept the declaration before the application can be ready for submission.',
      step: 3,
    });
  return errors;
}
export const quantityLabels = {
  settingCount: 'Papers set',
  moderationCount: 'Papers moderated',
  translationCount: 'Papers translated',
  scriptCount: 'Scripts marked',
  secondMarkingCount: 'Scripts second-marked',
} satisfies Partial<Record<keyof PaperRow, string>>;
