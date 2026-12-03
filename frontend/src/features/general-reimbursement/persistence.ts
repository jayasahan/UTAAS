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

export interface GeneralExpenseRow {
  id: number;
  date: string;
  description: string;
  category: string;
  receiptNumber: string;
  amount: string;
}

export interface GeneralReimbursementOptions extends SharedDropdownOptions {
  expenseCategories: string[];
}

export const DEFAULT_EXPENSE_CATEGORIES: readonly string[] = [
  'Travel & Subsistence',
  'Stationery & Printing',
  'Laboratory & Consumables',
  'Workshop / Seminar Registration',
  'Equipment & Maintenance',
  'Other Approved Expense',
];

export const DEFAULT_GENERAL_DOCUMENT_CATEGORIES: readonly DocumentCategoryOption[] =
  [
    { value: 'RECEIPT', label: 'Official Payment Receipt' },
    { value: 'TAX_INVOICE', label: 'Tax Invoice / Bill' },
    { value: 'APPROVAL_LETTER', label: 'Prior Approval Letter' },
    { value: 'BANK_SLIP', label: 'Bank Deposit / Transfer Slip' },
    { value: 'OTHER', label: 'Other Supporting Evidence' },
  ];

export function newExpenseRow(id: number): GeneralExpenseRow {
  return {
    id,
    date: '',
    description: '',
    category: '',
    receiptNumber: '',
    amount: '',
  };
}

export function decodeGeneralReimbursementOptions(
  value: unknown,
): GeneralReimbursementOptions {
  const data = record(value);
  const shared = decodeSharedDropdowns(
    data,
    DEFAULT_GENERAL_DOCUMENT_CATEGORIES,
  );
  const expenseCategories =
    Array.isArray(data.expenseCategories) && data.expenseCategories.length > 0
      ? data.expenseCategories
          .filter(
            (entry): entry is string =>
              typeof entry === 'string' && Boolean(entry.trim()),
          )
          .map((entry) => entry.trim())
      : [...DEFAULT_EXPENSE_CATEGORIES];

  return {
    ...shared,
    expenseCategories,
  };
}

function isRowBlank(row: GeneralExpenseRow): boolean {
  return (
    !row.date.trim() &&
    !row.description.trim() &&
    !row.category.trim() &&
    !row.receiptNumber.trim() &&
    !row.amount.trim()
  );
}

export function validateGeneralExpenseRows(
  rows: readonly GeneralExpenseRow[],
): string | null {
  const activeRows = rows.filter((row) => !isRowBlank(row));
  if (activeRows.length === 0)
    return 'Enter at least one expense entry with date, description, and amount.';

  let totalCents = 0;
  for (let i = 0; i < activeRows.length; i += 1) {
    const row = activeRows[i]!;
    const label = `Expense entry ${i + 1}`;
    if (!row.date.trim()) return `${label}: select an expense date.`;
    if (!row.description.trim())
      return `${label}: enter an expense description.`;
    if (!row.amount.trim()) return `${label}: enter an amount in LKR.`;
    const amount = Number(row.amount);
    if (!Number.isFinite(amount) || amount < 0)
      return `${label}: amount must be a non-negative number.`;
    totalCents += Math.round(amount * 100);
  }

  if (totalCents <= 0)
    return 'Total reimbursement amount must be greater than zero.';

  return null;
}

export function toGeneralDraftPayload(args: {
  personal: PersonalInfo;
  expenses: readonly GeneralExpenseRow[];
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

  const expenses = args.expenses
    .filter((row) => !isRowBlank(row))
    .map((row, index) => {
      const amount = parseOptionalNonNegativeNumber(
        row.amount,
        `Expense entry ${index + 1} amount`,
      );
      return {
        id: String(row.id),
        ...(row.date.trim() ? { date: row.date.trim() } : {}),
        ...(row.description.trim()
          ? { description: row.description.trim() }
          : {}),
        ...(amount !== undefined ? { amount } : {}),
        ...(row.category.trim() ? { category: row.category.trim() } : {}),
        ...(row.receiptNumber.trim()
          ? { receiptNumber: row.receiptNumber.trim() }
          : {}),
      };
    });

  return {
    personal: { ...args.personal },
    expenses,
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

export function toGeneralSubmitPayload(args: {
  personal: PersonalInfo;
  expenses: readonly GeneralExpenseRow[];
  uploadedDocuments: readonly PersistedDocument[];
  pendingLocalCount: number;
  declaration: boolean;
  comments?: string;
}) {
  if (args.pendingLocalCount > 0)
    throw new Error(
      'Upload or remove locally selected files before submitting.',
    );
  if (args.uploadedDocuments.length === 0)
    throw new Error(
      'Upload at least one supporting document before submitting a general reimbursement claim.',
    );
  if (!args.declaration)
    throw new Error('Accept the declaration before submitting.');

  const rowError = validateGeneralExpenseRows(args.expenses);
  if (rowError) throw new Error(rowError);

  const expenses = args.expenses
    .filter((row) => !isRowBlank(row))
    .map((row, index) => ({
      id: String(row.id),
      date: row.date.trim(),
      description: row.description.trim(),
      amount: parseNonNegativeNumber(
        row.amount,
        `Expense entry ${index + 1} amount`,
      ),
      ...(row.category.trim() ? { category: row.category.trim() } : {}),
      ...(row.receiptNumber.trim()
        ? { receiptNumber: row.receiptNumber.trim() }
        : {}),
    }));

  return {
    personal: { ...args.personal },
    expenses,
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

export function restoreGeneralFormData(
  formData: Record<string, unknown>,
  allowedDocCategories?: readonly string[],
): {
  personal: PersonalInfo;
  expenses: GeneralExpenseRow[];
  uploadedDocuments: PersistedDocument[];
  declaration: boolean;
  selectedDocumentCategory: string;
  comments: string;
} {
  const personal = restorePersonalInfo(formData);
  const rawExpenses = Array.isArray(formData.expenses) ? formData.expenses : [];
  const expenses: GeneralExpenseRow[] =
    rawExpenses.length > 0
      ? rawExpenses.map((entry, index) => {
          const row =
            entry && typeof entry === 'object' && !Array.isArray(entry)
              ? (entry as Record<string, unknown>)
              : {};
          return {
            id: index + 1,
            date: stringOrEmpty(row.date),
            description: stringOrEmpty(row.description),
            category: stringOrEmpty(row.category),
            receiptNumber: stringOrEmpty(row.receiptNumber),
            amount:
              row.amount !== undefined && row.amount !== null
                ? stringOrEmpty(row.amount)
                : '',
          };
        })
      : [newExpenseRow(1)];

  const uploadedDocuments = restoreUploadedDocuments(
    formData,
    allowedDocCategories,
  );
  const rawCategory = stringOrEmpty(formData.selectedDocumentCategory);
  const validCategories =
    allowedDocCategories ??
    DEFAULT_GENERAL_DOCUMENT_CATEGORIES.map((entry) => entry.value);
  const selectedDocumentCategory = validCategories.includes(rawCategory)
    ? rawCategory
    : (validCategories[0] ?? 'RECEIPT');

  return {
    personal,
    expenses,
    uploadedDocuments,
    declaration: formData.declaration === true,
    selectedDocumentCategory,
    comments: stringOrEmpty(formData.comments),
  };
}
