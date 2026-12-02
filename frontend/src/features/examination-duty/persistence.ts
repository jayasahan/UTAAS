import { record } from '../../auth/contracts';
import type { PersistedDocument } from '../paper-marking/persistence';
import {
  decodeSharedDropdowns,
  parseNonNegativeNumber,
  parseOptionalNonNegativeNumber,
  restorePersonalInfo,
  restoreUploadedDocuments,
  stringOrEmpty,
  type DocumentCategoryOption,
  type PersonalInfo,
  type SharedDropdownOptions,
} from '../requests/reimbursementShared';

export interface ExaminationDutyEntry {
  id: number;
  date: string;
  duty: string;
  startTime: string;
  endTime: string;
  amount: string;
  dutyType: string;
  remarks: string;
}

export interface ExaminationDutyOptions extends SharedDropdownOptions {
  dutyTypes: string[];
}

export const DEFAULT_DUTY_TYPES: readonly string[] = [
  'Chief Invigilator',
  'Senior Invigilator',
  'Invigilator',
  'Practical Examination Supervision',
  'Oral / Viva Examination Duty',
  'Hall Supervisor',
  'Examination Coordinator',
];

export const DEFAULT_EXAM_DUTY_DOCUMENT_CATEGORIES: readonly DocumentCategoryOption[] =
  [
    {
      value: 'APPOINTMENT_LETTER',
      label: 'Invigilation / Duty Appointment Letter',
    },
    { value: 'EXAM_TIMETABLE', label: 'Examination Timetable' },
    { value: 'ATTENDANCE_SHEET', label: 'Signed Attendance / Duty Sheet' },
    { value: 'OTHER', label: 'Other Supporting Evidence' },
  ];

export function newDutyEntry(id: number): ExaminationDutyEntry {
  return {
    id,
    date: '',
    duty: '',
    startTime: '',
    endTime: '',
    amount: '',
    dutyType: '',
    remarks: '',
  };
}

export function decodeExaminationDutyOptions(
  value: unknown,
): ExaminationDutyOptions {
  const data = record(value);
  const shared = decodeSharedDropdowns(
    data,
    DEFAULT_EXAM_DUTY_DOCUMENT_CATEGORIES,
  );
  const dutyTypes =
    Array.isArray(data.dutyTypes) && data.dutyTypes.length > 0
      ? data.dutyTypes
          .filter(
            (entry): entry is string =>
              typeof entry === 'string' && Boolean(entry.trim()),
          )
          .map((entry) => entry.trim())
      : [...DEFAULT_DUTY_TYPES];

  return {
    ...shared,
    dutyTypes,
  };
}

function isDutyBlank(row: ExaminationDutyEntry): boolean {
  return (
    !row.date.trim() &&
    !row.duty.trim() &&
    !row.startTime.trim() &&
    !row.endTime.trim() &&
    !row.amount.trim() &&
    !row.dutyType.trim() &&
    !row.remarks.trim()
  );
}

export function validateExaminationDutyRows(
  rows: readonly ExaminationDutyEntry[],
): string | null {
  const activeRows = rows.filter((row) => !isDutyBlank(row));
  if (activeRows.length === 0)
    return 'Enter at least one examination duty entry before continuing.';

  let totalCents = 0;
  for (let i = 0; i < activeRows.length; i += 1) {
    const row = activeRows[i]!;
    const label = `Duty entry ${i + 1}`;
    if (!row.date.trim()) return `${label}: select a duty date.`;
    if (!row.duty.trim()) return `${label}: enter the examination duty.`;
    if (!row.startTime.trim()) return `${label}: select a start time.`;
    if (!row.endTime.trim()) return `${label}: select an end time.`;
    if (row.endTime.trim() <= row.startTime.trim())
      return `${label}: end time (${row.endTime}) must be after start time (${row.startTime}).`;
    if (!row.amount.trim()) return `${label}: enter a payment amount in LKR.`;
    const amount = Number(row.amount);
    if (!Number.isFinite(amount) || amount < 0)
      return `${label}: payment amount must be a non-negative number.`;
    if (!row.dutyType.trim()) return `${label}: select or enter a duty type.`;
    totalCents += Math.round(amount * 100);
  }

  if (totalCents <= 0)
    return 'Total examination duty amount must be greater than zero.';

  return null;
}

export function toExamDutyDraftPayload(args: {
  personal: PersonalInfo;
  duties: readonly ExaminationDutyEntry[];
  uploadedDocuments: readonly PersistedDocument[];
  pendingLocalCount: number;
  declaration: boolean;
  selectedDocumentCategory: string;
  comments?: string;
}) {
  if (args.pendingLocalCount > 0)
    throw new Error(
      'Upload or remove locally selected files before saving this draft.',
    );

  const duties = args.duties
    .filter((row) => !isDutyBlank(row))
    .map((row, index) => {
      const amount = parseOptionalNonNegativeNumber(
        row.amount,
        `Duty entry ${index + 1} payment amount`,
      );
      return {
        id: String(row.id),
        ...(row.date.trim() ? { date: row.date.trim() } : {}),
        ...(row.duty.trim() ? { duty: row.duty.trim() } : {}),
        ...(row.startTime.trim() ? { startTime: row.startTime.trim() } : {}),
        ...(row.endTime.trim() ? { endTime: row.endTime.trim() } : {}),
        ...(amount !== undefined ? { amount } : {}),
        ...(row.dutyType.trim() ? { dutyType: row.dutyType.trim() } : {}),
        ...(row.remarks.trim() ? { remarks: row.remarks.trim() } : {}),
      };
    });

  return {
    personal: { ...args.personal },
    duties,
    supportingDocuments: args.uploadedDocuments.map((doc) => ({
      name: doc.name,
      url: doc.url,
      documentType: doc.documentType,
      ...(doc.size === undefined ? {} : { size: doc.size }),
    })),
    declaration: args.declaration,
    selectedDocumentCategory: args.selectedDocumentCategory,
    ...(args.comments?.trim() ? { comments: args.comments.trim() } : {}),
  };
}

export function toExamDutySubmitPayload(args: {
  personal: PersonalInfo;
  duties: readonly ExaminationDutyEntry[];
  uploadedDocuments: readonly PersistedDocument[];
  pendingLocalCount: number;
  declaration: boolean;
  comments?: string;
}) {
  if (args.pendingLocalCount > 0)
    throw new Error(
      'Upload or remove locally selected files before submitting.',
    );
  if (!args.declaration)
    throw new Error('Accept the declaration before submitting.');

  const rowError = validateExaminationDutyRows(args.duties);
  if (rowError) throw new Error(rowError);

  const duties = args.duties
    .filter((row) => !isDutyBlank(row))
    .map((row, index) => ({
      id: String(row.id),
      date: row.date.trim(),
      duty: row.duty.trim(),
      startTime: row.startTime.trim(),
      endTime: row.endTime.trim(),
      amount: parseNonNegativeNumber(
        row.amount,
        `Duty entry ${index + 1} payment amount`,
      ),
      dutyType: row.dutyType.trim(),
      ...(row.remarks.trim() ? { remarks: row.remarks.trim() } : {}),
    }));

  return {
    personal: { ...args.personal },
    duties,
    supportingDocuments: args.uploadedDocuments.map((doc) => ({
      name: doc.name,
      url: doc.url,
      documentType: doc.documentType,
      ...(doc.size === undefined ? {} : { size: doc.size }),
    })),
    declaration: true,
    ...(args.comments?.trim() ? { comments: args.comments.trim() } : {}),
  };
}

export function restoreExamDutyFormData(
  formData: Record<string, unknown>,
  allowedDocCategories?: readonly string[],
): {
  personal: PersonalInfo;
  duties: ExaminationDutyEntry[];
  uploadedDocuments: PersistedDocument[];
  declaration: boolean;
  selectedDocumentCategory: string;
  comments: string;
} {
  const personal = restorePersonalInfo(formData);
  const rawDuties = Array.isArray(formData.duties) ? formData.duties : [];
  const duties: ExaminationDutyEntry[] =
    rawDuties.length > 0
      ? rawDuties.map((entry, index) => {
          const row =
            entry && typeof entry === 'object' && !Array.isArray(entry)
              ? (entry as Record<string, unknown>)
              : {};
          return {
            id: index + 1,
            date: stringOrEmpty(row.date),
            duty: stringOrEmpty(row.duty),
            startTime: stringOrEmpty(row.startTime),
            endTime: stringOrEmpty(row.endTime),
            amount:
              row.amount !== undefined && row.amount !== null
                ? stringOrEmpty(row.amount)
                : '',
            dutyType: stringOrEmpty(row.dutyType),
            remarks: stringOrEmpty(row.remarks),
          };
        })
      : [newDutyEntry(1)];

  const uploadedDocuments = restoreUploadedDocuments(
    formData,
    allowedDocCategories,
  );
  const rawCategory = stringOrEmpty(formData.selectedDocumentCategory);
  const validCategories =
    allowedDocCategories ??
    DEFAULT_EXAM_DUTY_DOCUMENT_CATEGORIES.map((entry) => entry.value);
  const selectedDocumentCategory = validCategories.includes(rawCategory)
    ? rawCategory
    : (validCategories[0] ?? 'APPOINTMENT_LETTER');

  return {
    personal,
    duties,
    uploadedDocuments,
    declaration: formData.declaration === true,
    selectedDocumentCategory,
    comments: stringOrEmpty(formData.comments),
  };
}
