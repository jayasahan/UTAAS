import type { RequestListItem } from './contracts';

export type ClaimKind =
  'general-reimbursement' | 'paper-marking' | 'examination-duty';

export interface ClaimCategoryOption {
  kind: ClaimKind;
  title: string;
  description: string;
  to: string;
}

export const CLAIM_CATEGORY_OPTIONS: readonly ClaimCategoryOption[] = [
  {
    kind: 'general-reimbursement',
    title: 'General reimbursement',
    description: 'Travel, purchases and other eligible expenses',
    to: '/requests/new/general-reimbursement',
  },
  {
    kind: 'paper-marking',
    title: 'Paper setting / marking',
    description: 'Assessment and examination paper payments',
    to: '/requests/new/paper-marking',
  },
  {
    kind: 'examination-duty',
    title: 'Examination duty',
    description: 'Invigilation and other examination duties',
    to: '/requests/new/examination-duty',
  },
];

export function resolveClaimKindFromType(requestType: string): ClaimKind {
  const normalized = requestType.trim().toLowerCase();
  if (
    normalized.includes('general reimbursement') ||
    normalized === 'general_reimbursement'
  )
    return 'general-reimbursement';
  if (
    normalized.includes('examination duty') ||
    normalized === 'examination_duty'
  )
    return 'examination-duty';
  return 'paper-marking';
}

export function detectClaimKind(
  formData: Record<string, unknown>,
  requestType?: string | null,
): ClaimKind {
  if (requestType) {
    const resolved = resolveClaimKindFromType(requestType);
    if (resolved !== 'paper-marking') return resolved;
  }
  if (Array.isArray(formData.expenses)) return 'general-reimbursement';
  if (Array.isArray(formData.duties)) return 'examination-duty';
  return 'paper-marking';
}

export function draftResumeHref(
  item: Pick<RequestListItem, 'id' | 'requestType' | 'requestTypeCode'>,
): string {
  const kind = resolveClaimKindFromType(
    item.requestTypeCode || item.requestType,
  );
  const encodedId = encodeURIComponent(item.id);
  if (kind === 'general-reimbursement')
    return `/requests/new/general-reimbursement?draftId=${encodedId}`;
  if (kind === 'examination-duty')
    return `/requests/new/examination-duty?draftId=${encodedId}`;
  return `/requests/new/paper-marking?draftId=${encodedId}`;
}

export function detailApiPathForKind(
  requestId: string,
  kind?: ClaimKind | null,
): string {
  const encodedId = encodeURIComponent(requestId);
  if (kind === 'general-reimbursement')
    return `/requests/general-reimbursement/${encodedId}`;
  if (kind === 'examination-duty')
    return `/requests/examination-duty/${encodedId}`;
  return `/requests/paper-marking/${encodedId}`;
}
