import { extractCourseCode, type FieldError, type PaperRow } from '../model';
import type { PaperStructureResponse } from './contracts';

/** Mirrors submission's exclusion of ALL claims belonging to the current applicant. */
export function settingAvailability(
  data: PaperStructureResponse | null,
  examinerId?: string,
) {
  if (!data?.exists || !examinerId) return null;
  const otherQuestions = data.claimsBreakdown.setting.claimants
    .filter((claimant) => claimant.examinerId !== examinerId)
    .reduce((sum, claimant) => sum + claimant.questionsClaimed, 0);
  const remaining = Math.max(
    0,
    data.paperStructure.totalQuestions - otherQuestions,
  );
  return {
    remaining,
    wholePaperAvailable: remaining >= data.paperStructure.totalQuestions,
  };
}
// Structural input accepts shared rows added to the claim model in PR #64.
type SettingQuotaRow = Pick<PaperRow, 'id' | 'settingCount'> & {
  semester?: string;
  courseCode?: string;
  title?: string;
  settingShare?: {
    isShared?: boolean;
    questionsClaimed?: number | string;
    totalQuestions?: number;
  };
  markingShare?: {
    isShared?: boolean;
    questionsClaimed?: number | string;
    totalQuestions?: number;
  };
};

export function rowCourseCode(
  row: { courseCode?: string; title?: string },
  fallbackCourseCode = '',
): string {
  const direct = row.courseCode?.trim().toUpperCase();
  if (direct) return direct;
  const extracted = row.title ? extractCourseCode(row.title) : '';
  if (extracted) return extracted;
  return fallbackCourseCode.trim().toUpperCase();
}

export function rowSemester(
  row: { semester?: string },
  fallbackSemester = '',
): string {
  return row.semester?.trim() || fallbackSemester.trim();
}

export function rowExamType(
  row: { examType?: string },
  fallbackExamType = '',
): string {
  return row.examType?.trim() || fallbackExamType.trim();
}

export function rowStructureLookup(
  structuresByKey: Readonly<Record<string, PaperStructureResponse | null>>,
  row: {
    semester?: string;
    examType?: string;
    courseCode?: string;
    title?: string;
  },
  fallbackCourseCode = '',
  fallbackSemester = '',
  fallbackExamType = '',
): PaperStructureResponse | null {
  const code = rowCourseCode(row, fallbackCourseCode);
  if (!code) return null;
  const sem = rowSemester(row, fallbackSemester);
  const examType = rowExamType(row, fallbackExamType);
  const fullKey = sem && examType ? `${code}::${sem}::${examType}` : '';
  const semKey = sem ? `${code}::${sem}` : code;
  return (
    (fullKey ? structuresByKey[fullKey] : undefined) ??
    structuresByKey[semKey] ??
    structuresByKey[code] ??
    null
  );
}

export function settingQuotaErrorsByCourse(
  papers: SettingQuotaRow[],
  structuresByCourse: Readonly<Record<string, PaperStructureResponse | null>>,
  examinerId?: string,
  fallbackCourseCode = '',
  fallbackSemester = '',
  fallbackExamType = '',
): FieldError[] {
  return papers.flatMap((row) => {
    const data = rowStructureLookup(
      structuresByCourse,
      row,
      fallbackCourseCode,
      fallbackSemester,
      fallbackExamType,
    );
    return settingQuotaErrors([row], data, examinerId);
  });
}
export function settingQuotaErrors(
  papers: SettingQuotaRow[],
  data: PaperStructureResponse | null,
  examinerId?: string,
): FieldError[] {
  const availability = settingAvailability(data, examinerId);
  return papers.flatMap((row): FieldError[] => {
    const errors: FieldError[] = [];
    const registeredTotal = data?.exists
      ? data.paperStructure.totalQuestions
      : undefined;
    if (row.settingShare?.isShared) {
      const claimed = Number(row.settingShare.questionsClaimed);
      const shareTotal = row.settingShare.totalQuestions ?? 0;
      if (!Number.isSafeInteger(claimed) || claimed < 1)
        errors.push({
          field: `${row.id}-settingShare-questions`,
          step: 1,
          message:
            'Enter a whole number of setting questions greater than zero.',
        });
      else if (registeredTotal !== undefined && registeredTotal !== shareTotal)
        errors.push({
          field: `${row.id}-settingShare-questions`,
          step: 1,
          message:
            'The registered question total changed. Turn sharing off and on again to refresh this allocation.',
        });
      else if (shareTotal > 0 && claimed > shareTotal)
        errors.push({
          field: `${row.id}-settingShare-questions`,
          step: 1,
          message: `Shared setting cannot exceed the total of ${shareTotal} questions in this paper.`,
        });
      else if (availability && claimed > availability.remaining)
        errors.push({
          field: `${row.id}-settingShare-questions`,
          step: 1,
          message: `Shared setting exceeds the current quota: only ${availability.remaining} questions remain after other examiners' claims.`,
        });
    } else if (
      availability &&
      Number(row.settingCount) > 0 &&
      !availability.wholePaperAvailable
    ) {
      errors.push({
        field: `${row.id}-settingCount`,
        step: 1,
        message: `Whole-paper setting is unavailable: other examiners have claimed questions and only ${availability.remaining} remain. Clear this setting quantity.`,
      });
    }
    if (row.markingShare?.isShared) {
      const claimed = Number(row.markingShare.questionsClaimed);
      const markingTotal = row.markingShare.totalQuestions ?? 0;
      if (
        !Number.isSafeInteger(claimed) ||
        claimed < 1 ||
        claimed > markingTotal
      )
        errors.push({
          field: `${row.id}-markingShare-questions`,
          step: 1,
          message: `Enter a whole number from 1 to ${markingTotal} for your marking share.`,
        });
      else if (
        registeredTotal !== undefined &&
        registeredTotal !== markingTotal
      )
        errors.push({
          field: `${row.id}-markingShare-questions`,
          step: 1,
          message:
            'The registered question total changed. Turn sharing off and on again to refresh this allocation.',
        });
    }
    return errors;
  });
}
