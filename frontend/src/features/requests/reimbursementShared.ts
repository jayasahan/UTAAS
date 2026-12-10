import { record, text } from '../../auth/contracts';
import { ApiError } from '../../services/apiClient';
import {
  DEFAULT_DEPARTMENTS,
  DEFAULT_DESIGNATIONS,
  DEFAULT_STAFF_MEMBERS,
  type DepartmentOption,
  type StaffDirectoryOption,
} from '../paper-marking/academicOptions';
import type {
  PersistedClaim,
  PersistedDocument,
} from '../paper-marking/persistence';

export interface PersonalInfo {
  fullName: string;
  designation: string;
  department: string;
  staffId: string;
  referenceTitle: string;
  address?: string;
}

export interface DocumentCategoryOption {
  value: string;
  label: string;
}

export interface LocalDocument {
  id: string;
  file: File;
  category: string;
}

export interface SharedDropdownOptions {
  designations: string[];
  departments: DepartmentOption[];
  staffMembers: StaffDirectoryOption[];
  documentCategories: DocumentCategoryOption[];
  userDepartmentCode: string | null;
}

export interface UploadedReimbursementDocument extends PersistedDocument {
  mimetype: string;
}

export const MAX_UPLOAD_FILES = 10;
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/jpg',
]);

export function apiFailureMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError)
    return error.validationMessages.join(' ') || error.message;
  return error instanceof Error ? error.message : fallback;
}

export function amountInCents(value: string): number {
  if (!value.trim()) return 0;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) return 0;
  const cents = Math.round(amount * 100);
  return Number.isSafeInteger(cents) ? cents : 0;
}

export function formatLkrCents(cents: number): string {
  return `LKR ${new Intl.NumberFormat('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(cents / 100)}`;
}

export function formatLkrAmount(amount: number): string {
  return `LKR ${new Intl.NumberFormat('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)}`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}

export function stringOrEmpty(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number'
    ? String(value)
    : '';
}

export function parseNonNegativeNumber(value: string, label: string): number {
  const trimmed = value.trim();
  if (!trimmed) throw new Error(`${label} is required.`);
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0)
    throw new Error(`${label} must be a non-negative number.`);
  return Number(parsed.toFixed(2));
}

export function parseOptionalNonNegativeNumber(
  value: string,
  label: string,
): number | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0)
    throw new Error(`${label} must be a non-negative number.`);
  return Number(parsed.toFixed(2));
}

export function validateSelectedFiles(
  files: File[],
  existingCount: number,
  category: string,
  nextId: () => string,
): { accepted: LocalDocument[]; errors: string[] } {
  const accepted: LocalDocument[] = [];
  const errors: string[] = [];
  let total = existingCount;

  for (const file of files) {
    if (total >= MAX_UPLOAD_FILES) {
      errors.push(
        `Up to ${MAX_UPLOAD_FILES} supporting documents can be added.`,
      );
      break;
    }
    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      errors.push(
        `${file.name} is not a supported format. Select a PDF, PNG, or JPEG file.`,
      );
      continue;
    }
    if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
      errors.push(`${file.name} exceeds the 10 MiB limit or is empty.`);
      continue;
    }
    accepted.push({ id: nextId(), file, category });
    total += 1;
  }

  return { accepted, errors };
}

export function decodeDocumentReference(
  value: unknown,
  allowedCategories?: readonly string[],
): PersistedDocument {
  const data = record(value);
  const url = text(data.url);
  const prefix = '/api/v1/requests/documents/';
  const filename = url.slice(prefix.length);
  if (
    !url.startsWith(prefix) ||
    !filename ||
    filename.includes('/') ||
    filename.includes('..') ||
    filename.includes('?') ||
    filename.includes('#')
  )
    throw new Error('Invalid uploaded document reference');
  const documentType = text(data.documentType);
  if (
    allowedCategories &&
    allowedCategories.length > 0 &&
    !allowedCategories.includes(documentType)
  )
    throw new Error('Invalid uploaded document category');
  const size = data.size;
  if (
    size !== undefined &&
    (typeof size !== 'number' || !Number.isSafeInteger(size) || size < 0)
  )
    throw new Error('Invalid uploaded document size');
  return {
    name: text(data.name),
    url,
    documentType,
    ...(typeof size === 'number' ? { size } : {}),
  };
}

export function decodeUploadedReimbursementDocument(
  value: unknown,
  allowedCategories?: readonly string[],
): UploadedReimbursementDocument {
  const data = record(value);
  const reference = decodeDocumentReference(data, allowedCategories);
  const size = data.size;
  if (typeof size !== 'number' || !Number.isSafeInteger(size) || size < 1)
    throw new Error('Invalid uploaded document size');
  const mimetype = text(data.mimetype);
  if (!ALLOWED_MIME_TYPES.has(mimetype))
    throw new Error('Invalid uploaded document type');
  return { ...reference, mimetype };
}

export function decodePersistedReimbursementClaim(
  value: unknown,
): PersistedClaim {
  const data = record(value);
  const amount = Number(data.totalAmount);
  if (!Number.isFinite(amount) || amount < 0)
    throw new Error('Invalid claim amount');
  return {
    id: text(data.id),
    trackingNumber: text(data.trackingNumber),
    status: text(data.status),
    totalAmount: amount,
    formData: record(data.formData),
  };
}

export function decodeSubmittedReimbursementClaim(
  value: unknown,
): PersistedClaim {
  const claim = decodePersistedReimbursementClaim(value);
  if (claim.status !== 'UNDER_REVIEW')
    throw new Error('The server did not confirm claim submission.');
  return claim;
}

export function decodeSharedDropdowns(
  data: Record<string, unknown>,
  defaultDocumentCategories: readonly DocumentCategoryOption[],
): SharedDropdownOptions {
  const designations =
    Array.isArray(data.designations) && data.designations.length > 0
      ? data.designations
          .filter(
            (entry): entry is string =>
              typeof entry === 'string' && Boolean(entry.trim()),
          )
          .map((entry) => entry.trim())
      : DEFAULT_DESIGNATIONS;

  const departments: DepartmentOption[] =
    Array.isArray(data.departments) && data.departments.length > 0
      ? data.departments.map((entry) => {
          const item = record(entry);
          return {
            code: text(item.code),
            name: text(item.name),
            label:
              typeof item.label === 'string' && item.label.trim()
                ? item.label.trim()
                : `${text(item.code)} — ${text(item.name)}`,
          };
        })
      : DEFAULT_DEPARTMENTS;

  const staffMembers: StaffDirectoryOption[] =
    Array.isArray(data.staffMembers) && data.staffMembers.length > 0
      ? data.staffMembers.map((entry) => {
          const item = record(entry);
          return {
            staffId: text(item.staffId),
            fullName: text(item.fullName),
            email: typeof item.email === 'string' ? item.email : '',
            designation:
              typeof item.designation === 'string' ? item.designation : '',
            departmentCode:
              typeof item.departmentCode === 'string'
                ? item.departmentCode
                : '',
            departmentName:
              typeof item.departmentName === 'string'
                ? item.departmentName
                : '',
          };
        })
      : DEFAULT_STAFF_MEMBERS;

  const documentCategories: DocumentCategoryOption[] =
    Array.isArray(data.documentCategories) && data.documentCategories.length > 0
      ? data.documentCategories.map((entry) => {
          const item = record(entry);
          return {
            value: text(item.value),
            label: text(item.label),
          };
        })
      : [...defaultDocumentCategories];

  const userDepartmentCode =
    typeof data.userDepartmentCode === 'string' &&
    data.userDepartmentCode.trim()
      ? data.userDepartmentCode.trim()
      : null;

  return {
    designations,
    departments,
    staffMembers,
    documentCategories,
    userDepartmentCode,
  };
}

export function restorePersonalInfo(
  formData: Record<string, unknown>,
): PersonalInfo {
  const personal =
    formData.personal &&
    typeof formData.personal === 'object' &&
    !Array.isArray(formData.personal)
      ? (formData.personal as Record<string, unknown>)
      : {};
  const address = stringOrEmpty(personal.address);
  return {
    fullName: stringOrEmpty(personal.fullName),
    designation: stringOrEmpty(personal.designation),
    department: stringOrEmpty(personal.department),
    staffId: stringOrEmpty(personal.staffId),
    referenceTitle: stringOrEmpty(personal.referenceTitle),
    ...(address ? { address } : {}),
  };
}

export function restoreUploadedDocuments(
  formData: Record<string, unknown>,
  allowedCategories?: readonly string[],
): PersistedDocument[] {
  if (!Array.isArray(formData.supportingDocuments)) return [];
  return formData.supportingDocuments.map((entry) => ({
    ...decodeDocumentReference(entry, allowedCategories),
    attachedToClaim: true,
  }));
}
