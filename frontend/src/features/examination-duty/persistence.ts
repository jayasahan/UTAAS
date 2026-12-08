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

export interface ExaminationDutyServiceDetails {
  financialYear: string;
  programme: string;
  project: string;
  expenditureItem: string;
  examination: string;
  examinationCentreHall: string;
  dutyPerformed: string;
}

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
  financialYears: string[];
  serviceRoles: string[];
  examTypes: string[];
  dutyTypes: string[];
}

export const DEFAULT_EXAM_DUTY_FINANCIAL_YEARS: readonly string[] = [
  '2026',
  '2025',
  '2024',
  '2023',
];

export const DEFAULT_EXAM_DUTY_PROGRAMME = '02';
export const DEFAULT_EXAM_DUTY_PROJECT = '17';

export const DEFAULT_SERVICE_ROLES: readonly string[] = [
  'Hall Supervisor',
  'Invigilator',
  'Hall Attendant',
  'Laboratory Technician',
  'Laboratory Attendant',
  'Laboratory Labourer',
];

export const DEFAULT_EXAM_TYPES: readonly string[] = [
  'End Semester Examination',
  'First & Qualifying Examination',
  'Mid Semester Examination',
  'Continuous Assessment (CA)',
  'Practical / Laboratory Examination',
  'Comprehensive Design Project (CDP) / FYP',
  'Postgraduate Examination',
];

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

export function emptyServiceDetails(): ExaminationDutyServiceDetails {
  return {
    financialYear: '',
    programme: DEFAULT_EXAM_DUTY_PROGRAMME,
    project: DEFAULT_EXAM_DUTY_PROJECT,
    expenditureItem: '',
    examination: '',
    examinationCentreHall: '',
    dutyPerformed: '',
  };
}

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
  const financialYears =
    Array.isArray(data.financialYears) && data.financialYears.length > 0
      ? data.financialYears
          .filter(
            (entry): entry is string =>
              typeof entry === 'string' && Boolean(entry.trim()),
          )
          .map((entry) => entry.trim())
      : [...DEFAULT_EXAM_DUTY_FINANCIAL_YEARS];
  const serviceRoles =
    Array.isArray(data.serviceRoles) && data.serviceRoles.length > 0
      ? data.serviceRoles
          .filter(
            (entry): entry is string =>
              typeof entry === 'string' && Boolean(entry.trim()),
          )
          .map((entry) => entry.trim())
      : [...DEFAULT_SERVICE_ROLES];
  const examTypes =
    Array.isArray(data.examTypes) && data.examTypes.length > 0
      ? data.examTypes
          .filter(
            (entry): entry is string =>
              typeof entry === 'string' && Boolean(entry.trim()),
          )
          .map((entry) => entry.trim())
      : [...DEFAULT_EXAM_TYPES];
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
    financialYears,
    serviceRoles,
    examTypes,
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

export function validateExaminationDutyServiceDetails(
  details: ExaminationDutyServiceDetails,
): string | null {
  if (!details.financialYear.trim()) return 'Enter the financial year.';
  if (!details.programme.trim()) return 'Enter the programme.';
  if (!details.project.trim()) return 'Enter the project.';
  if (!details.expenditureItem.trim()) return 'Enter the expenditure item.';
  if (!details.examination.trim()) return 'Enter the examination.';
  if (!details.examinationCentreHall.trim())
    return 'Enter the examination centre / hall.';
  if (!details.dutyPerformed.trim())
    return 'Enter the examination duty performed.';
  return null;
}

function normalizeServiceDetails(
  details: ExaminationDutyServiceDetails,
): ExaminationDutyServiceDetails {
  return {
    financialYear: details.financialYear.trim(),
    programme: details.programme.trim(),
    project: details.project.trim(),
    expenditureItem: details.expenditureItem.trim(),
    examination: details.examination.trim(),
    examinationCentreHall: details.examinationCentreHall.trim(),
    dutyPerformed: details.dutyPerformed.trim(),
  };
}

export function restoreExamDutyServiceDetails(
  formData: Record<string, unknown>,
): ExaminationDutyServiceDetails {
  const raw =
    formData.serviceDetails &&
    typeof formData.serviceDetails === 'object' &&
    !Array.isArray(formData.serviceDetails)
      ? (formData.serviceDetails as Record<string, unknown>)
      : {};
  return {
    financialYear: stringOrEmpty(raw.financialYear),
    programme: stringOrEmpty(raw.programme),
    project: stringOrEmpty(raw.project),
    expenditureItem: stringOrEmpty(raw.expenditureItem),
    examination: stringOrEmpty(raw.examination),
    examinationCentreHall: stringOrEmpty(raw.examinationCentreHall),
    dutyPerformed: stringOrEmpty(raw.dutyPerformed),
  };
}

export function toExamDutyDraftPayload(args: {
  personal: PersonalInfo;
  serviceDetails: ExaminationDutyServiceDetails;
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
    serviceDetails: normalizeServiceDetails(args.serviceDetails),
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
  serviceDetails: ExaminationDutyServiceDetails;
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

  const serviceError = validateExaminationDutyServiceDetails(
    args.serviceDetails,
  );
  if (serviceError) throw new Error(serviceError);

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
    serviceDetails: normalizeServiceDetails(args.serviceDetails),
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
  serviceDetails: ExaminationDutyServiceDetails;
  duties: ExaminationDutyEntry[];
  uploadedDocuments: PersistedDocument[];
  declaration: boolean;
  selectedDocumentCategory: string;
  comments: string;
} {
  const personal = restorePersonalInfo(formData);
  const restoredService = restoreExamDutyServiceDetails(formData);
  const serviceDetails: ExaminationDutyServiceDetails = {
    ...restoredService,
    programme: restoredService.programme || DEFAULT_EXAM_DUTY_PROGRAMME,
    project: restoredService.project || DEFAULT_EXAM_DUTY_PROJECT,
  };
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
    serviceDetails,
    duties,
    uploadedDocuments,
    declaration: formData.declaration === true,
    selectedDocumentCategory,
    comments: stringOrEmpty(formData.comments),
  };
}
