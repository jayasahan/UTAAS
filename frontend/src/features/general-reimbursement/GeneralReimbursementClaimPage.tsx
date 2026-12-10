import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { decodeProfile } from '../../auth/contracts';
import { useSession } from '../../auth/session';
import { Button } from '../../components/common/Button';
import { Card } from '../../components/common/Card';
import { Alert, Skeleton } from '../../components/common/Feedback';
import {
  Checkbox,
  Input,
  Textarea,
} from '../../components/common/FormControls';
import { Table, TableCell, TableHead } from '../../components/common/Table';
import {
  DEFAULT_DEPARTMENTS,
  DEFAULT_DESIGNATIONS,
  DEFAULT_STAFF_MEMBERS,
} from '../paper-marking/academicOptions';
import { SelectableInput } from '../paper-marking/components/InformationStep';
import type {
  PersistedClaim,
  PersistedDocument,
} from '../paper-marking/persistence';
import { useRequestResource } from '../requests/useRequestResource';
import {
  ReimbursementDocumentsStep,
  ReimbursementPersonalStep,
  SectionHeading,
  SummaryValue,
} from '../requests/ReimbursementFormParts';
import {
  amountInCents,
  apiFailureMessage,
  decodePersistedReimbursementClaim,
  decodeSubmittedReimbursementClaim,
  decodeUploadedReimbursementDocument,
  formatLkrAmount,
  formatLkrCents,
  validateSelectedFiles,
  type LocalDocument,
  type PersonalInfo,
} from '../requests/reimbursementShared';
import {
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_FINANCIAL_YEARS,
  DEFAULT_GENERAL_DOCUMENT_CATEGORIES,
  decodeGeneralReimbursementOptions,
  emptyVoucherDetails,
  newExpenseRow,
  restoreGeneralFormData,
  toGeneralDraftPayload,
  toGeneralSubmitPayload,
  validateGeneralExpenseRows,
  validateGeneralVoucherDetails,
  type GeneralExpenseRow,
  type GeneralVoucherDetails,
} from './persistence';

type StepNumber = 1 | 2 | 3 | 4;

const steps = [
  'Personal & Application',
  'Claim Details',
  'Supporting Documents',
  'Review & Submit',
] as const;

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function GeneralReimbursementClaimPage() {
  const session = useSession();
  const location = useLocation();
  const navigate = useNavigate();
  const search = new URLSearchParams(location.search);
  const queryCorrectionId = search.get('correctionId');
  const correctionMode = search.has('correctionId');
  const validQueryCorrectionId =
    queryCorrectionId && uuidPattern.test(queryCorrectionId)
      ? queryCorrectionId
      : null;
  const queryDraftId = correctionMode ? null : search.get('draftId');
  const validQueryDraftId =
    queryDraftId && uuidPattern.test(queryDraftId) ? queryDraftId : null;
  const loadClaimId = validQueryCorrectionId ?? validQueryDraftId;

  const profile = useRequestResource(
    session.client ? '/auth/me' : null,
    decodeProfile,
  );
  const dropdownOptions = useRequestResource(
    session.client
      ? '/requests/general-reimbursement/options/form-dropdowns'
      : null,
    decodeGeneralReimbursementOptions,
  );

  const [step, setStep] = useState<StepNumber>(1);
  const [personalOverrides, setPersonalOverrides] = useState<
    Partial<PersonalInfo>
  >({});
  const [voucherDetails, setVoucherDetails] =
    useState<GeneralVoucherDetails>(emptyVoucherDetails);
  const [expenses, setExpenses] = useState<GeneralExpenseRow[]>([
    newExpenseRow(1),
  ]);
  const [selectedCategory, setSelectedCategory] = useState<string>('RECEIPT');
  const [localDocuments, setLocalDocuments] = useState<LocalDocument[]>([]);
  const [uploadedDocuments, setUploadedDocuments] = useState<
    PersistedDocument[]
  >([]);
  const [fileErrors, setFileErrors] = useState<string[]>([]);
  const [uploadStatus, setUploadStatus] = useState<
    Record<string, 'uploading' | 'error'>
  >({});
  const [uploadErrors, setUploadErrors] = useState<Record<string, string>>({});
  const [declarationAccepted, setDeclarationAccepted] = useState(false);
  const [comments, setComments] = useState('');
  const [personalAttempted, setPersonalAttempted] = useState(false);
  const [voucherAttempted, setVoucherAttempted] = useState(false);
  const [expenseError, setExpenseError] = useState('');
  const [documentError, setDocumentError] = useState('');
  const [draftBusy, setDraftBusy] = useState(Boolean(loadClaimId));
  const [draftError, setDraftError] = useState(
    correctionMode && !validQueryCorrectionId
      ? 'The correction identifier in the URL is invalid.'
      : queryDraftId && !validQueryDraftId
        ? 'The draft identifier in the URL is invalid.'
        : '',
  );
  const [draftMessage, setDraftMessage] = useState('');
  const [submitBusy, setSubmitBusy] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [savedClaim, setSavedClaim] = useState<Pick<
    PersistedClaim,
    'id' | 'trackingNumber' | 'totalAmount'
  > | null>(null);

  const nextExpenseId = useRef(2);
  const nextFileId = useRef(1);
  const loadedDraftId = useRef('');
  const uploadLocks = useRef(new Set<string>());
  const submitLock = useRef(false);

  const options = dropdownOptions.data;
  const designations = options?.designations ?? DEFAULT_DESIGNATIONS;
  const departments = options?.departments ?? DEFAULT_DEPARTMENTS;
  const staffMembers = options?.staffMembers ?? DEFAULT_STAFF_MEMBERS;
  const financialYears = options?.financialYears ?? DEFAULT_FINANCIAL_YEARS;
  const expenseCategories =
    options?.expenseCategories ?? DEFAULT_EXPENSE_CATEGORIES;
  const documentCategories =
    options?.documentCategories ?? DEFAULT_GENERAL_DOCUMENT_CATEGORIES;
  const allowedDocCategoryValues = documentCategories.map((c) => c.value);
  const financialYearOptions = [
    ...financialYears.map((year) => ({ value: year, label: year })),
    ...(voucherDetails.financialYear &&
    !financialYears.includes(voucherDetails.financialYear)
      ? [
          {
            value: voucherDetails.financialYear,
            label: voucherDetails.financialYear,
          },
        ]
      : []),
  ];

  const loadedProfile = profile.data;
  const personal: PersonalInfo = {
    fullName:
      personalOverrides.fullName ??
      loadedProfile?.fullName ??
      session.user?.fullName ??
      '',
    designation:
      personalOverrides.designation ?? loadedProfile?.designation ?? '',
    department:
      personalOverrides.department ??
      loadedProfile?.departmentCode ??
      options?.userDepartmentCode ??
      session.user?.departmentCode ??
      '',
    staffId: personalOverrides.staffId ?? loadedProfile?.staffId ?? '',
    referenceTitle: personalOverrides.referenceTitle ?? '',
  };

  useEffect(() => {
    if (
      !loadClaimId ||
      !session.client ||
      loadedDraftId.current === loadClaimId
    )
      return;
    let active = true;
    const controller = new AbortController();
    loadedDraftId.current = loadClaimId;
    setDraftBusy(true);
    setDraftError('');

    void session.client
      .get(
        `/requests/general-reimbursement/${encodeURIComponent(loadClaimId)}`,
        decodePersistedReimbursementClaim,
        controller.signal,
      )
      .then((claim) => {
        if (!active) return;
        if (correctionMode && claim.status !== 'RETURNED_FOR_CORRECTION') {
          setDraftError(
            'Only claims returned for correction can be edited here.',
          );
          return;
        }
        const restored = restoreGeneralFormData(claim.formData);
        setPersonalOverrides(restored.personal);
        setVoucherDetails(restored.voucherDetails);
        setExpenses(restored.expenses);
        nextExpenseId.current = restored.expenses.length + 1;
        setUploadedDocuments(restored.uploadedDocuments);
        setDeclarationAccepted(restored.declaration);
        setSelectedCategory(restored.selectedDocumentCategory);
        setComments(restored.comments);
        setSavedClaim({
          id: claim.id,
          trackingNumber: claim.trackingNumber,
          totalAmount: claim.totalAmount,
        });
        setDraftMessage(
          correctionMode
            ? `Loaded returned claim ${claim.trackingNumber} for correction.`
            : `Resumed draft ${claim.trackingNumber}.`,
        );
      })
      .catch((error: unknown) => {
        if (!active || controller.signal.aborted) return;
        loadedDraftId.current = '';
        setDraftError(
          apiFailureMessage(
            error,
            correctionMode
              ? 'Could not load the returned claim.'
              : 'Could not load the saved draft.',
          ),
        );
      })
      .finally(() => {
        if (active) setDraftBusy(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [loadClaimId, correctionMode, session.client]);

  const totalCents = expenses.reduce(
    (sum, row) => sum + amountInCents(row.amount),
    0,
  );
  const activeDraftId = savedClaim?.id ?? loadClaimId ?? undefined;
  const canPersist = Boolean(session.client) && !draftBusy;

  const personalErrors = {
    fullName:
      personalAttempted && !personal.fullName.trim()
        ? 'Enter your full name.'
        : undefined,
    designation:
      personalAttempted && !personal.designation.trim()
        ? 'Enter your designation.'
        : undefined,
    department:
      personalAttempted && !personal.department.trim()
        ? 'Enter your department.'
        : undefined,
    staffId:
      personalAttempted && !personal.staffId.trim()
        ? 'Enter your staff ID.'
        : undefined,
  };

  const voucherErrors = {
    financialYear:
      voucherAttempted && !voucherDetails.financialYear.trim()
        ? 'Enter the financial year.'
        : undefined,
    programme:
      voucherAttempted && !voucherDetails.programme.trim()
        ? 'Enter the programme.'
        : undefined,
    expenditureItem:
      voucherAttempted && !voucherDetails.expenditureItem.trim()
        ? 'Enter the expenditure item.'
        : undefined,
    project:
      voucherAttempted && !voucherDetails.project.trim()
        ? 'Enter the project.'
        : undefined,
    description:
      voucherAttempted && !voucherDetails.description.trim()
        ? 'Enter the claim description.'
        : undefined,
  };

  function changePersonal(key: keyof PersonalInfo, value: string) {
    setPersonalOverrides((current) => ({ ...current, [key]: value }));
    setDeclarationAccepted(false);
  }

  function changeVoucherDetail(
    key: keyof GeneralVoucherDetails,
    value: string,
  ) {
    setVoucherDetails((current) => ({ ...current, [key]: value }));
    setDeclarationAccepted(false);
  }

  function changeExpense(
    id: number,
    key: keyof Omit<GeneralExpenseRow, 'id'>,
    value: string,
  ) {
    setExpenses((current) =>
      current.map((expense) =>
        expense.id === id ? { ...expense, [key]: value } : expense,
      ),
    );
    setExpenseError('');
    setDeclarationAccepted(false);
  }

  function addExpense() {
    const id = nextExpenseId.current++;
    setExpenses((current) => [...current, newExpenseRow(id)]);
    setExpenseError('');
    setDeclarationAccepted(false);
  }

  function removeExpense(id: number) {
    setExpenses((current) => {
      if (current.length === 1) return [newExpenseRow(nextExpenseId.current++)];
      return current.filter((expense) => expense.id !== id);
    });
    setExpenseError('');
    setDeclarationAccepted(false);
  }

  function selectFiles(files: File[]) {
    if (!files.length) return;
    const result = validateSelectedFiles(
      files,
      localDocuments.length + uploadedDocuments.length,
      selectedCategory,
      () => `local-doc-${nextFileId.current++}`,
    );
    setFileErrors(result.errors);
    if (result.accepted.length > 0) {
      setLocalDocuments((current) => [...current, ...result.accepted]);
      setDeclarationAccepted(false);
    }
  }

  async function uploadDocument(doc: LocalDocument) {
    if (!session.client || uploadLocks.current.has(doc.id)) return;
    uploadLocks.current.add(doc.id);
    setUploadStatus((current) => ({ ...current, [doc.id]: 'uploading' }));
    setUploadErrors((current) => {
      const next = { ...current };
      delete next[doc.id];
      return next;
    });
    try {
      const uploaded = await session.client.upload(
        '/requests/upload',
        doc.file,
        doc.category,
        (value) =>
          decodeUploadedReimbursementDocument(value, allowedDocCategoryValues),
        activeDraftId,
      );
      setUploadedDocuments((current) => [
        ...current,
        { ...uploaded, attachedToClaim: false },
      ]);
      setDocumentError('');
      setLocalDocuments((current) =>
        current.filter((entry) => entry.id !== doc.id),
      );
      setUploadStatus((current) => {
        const next = { ...current };
        delete next[doc.id];
        return next;
      });
    } catch (error: unknown) {
      setUploadStatus((current) => ({ ...current, [doc.id]: 'error' }));
      setUploadErrors((current) => ({
        ...current,
        [doc.id]: apiFailureMessage(error, 'Could not upload this file.'),
      }));
    } finally {
      uploadLocks.current.delete(doc.id);
    }
  }

  function removeLocalDocument(id: string) {
    setLocalDocuments((current) => current.filter((entry) => entry.id !== id));
    setUploadStatus((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
    setUploadErrors((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
    setDeclarationAccepted(false);
  }

  function removeUploadedDocument(url: string) {
    setUploadedDocuments((current) =>
      current.filter((entry) => entry.url !== url),
    );
    setDeclarationAccepted(false);
  }

  function nextStep() {
    if (step === 1) {
      setPersonalAttempted(true);
      const firstMissing = [
        { id: 'general-reimbursement-name', value: personal.fullName },
        {
          id: 'general-reimbursement-designation',
          value: personal.designation,
        },
        {
          id: 'general-reimbursement-department',
          value: personal.department,
        },
        { id: 'general-reimbursement-staff-id', value: personal.staffId },
      ].find(({ value }) => !value.trim());
      if (firstMissing) {
        document.getElementById(firstMissing.id)?.focus();
        return;
      }
    }
    if (step === 2) {
      setVoucherAttempted(true);
      const firstMissingVoucher = [
        {
          id: 'general-reimbursement-financial-year',
          value: voucherDetails.financialYear,
        },
        {
          id: 'general-reimbursement-programme',
          value: voucherDetails.programme,
        },
        {
          id: 'general-reimbursement-expenditure-item',
          value: voucherDetails.expenditureItem,
        },
        {
          id: 'general-reimbursement-project',
          value: voucherDetails.project,
        },
        {
          id: 'general-reimbursement-description',
          value: voucherDetails.description,
        },
      ].find(({ value }) => !value.trim());
      if (firstMissingVoucher) {
        document.getElementById(firstMissingVoucher.id)?.focus();
        return;
      }

      const validationMessage = validateGeneralExpenseRows(expenses);
      if (validationMessage) {
        setExpenseError(validationMessage);
        return;
      }
      setExpenseError('');
    }
    if (step === 3) {
      if (localDocuments.length > 0) {
        setDocumentError(
          'Upload or remove all locally selected files before continuing.',
        );
        return;
      }
      if (uploadedDocuments.length === 0) {
        setDocumentError(
          'Upload at least one supporting document (receipt, invoice, or approval letter) before continuing.',
        );
        return;
      }
      setDocumentError('');
    }
    setStep((current) => Math.min(4, current + 1) as StepNumber);
  }

  function previousStep() {
    setStep((current) => Math.max(1, current - 1) as StepNumber);
  }

  async function saveDraft() {
    if (!session.client || draftBusy) return;
    setDraftError('');
    setDraftMessage('');
    let payload;
    try {
      payload = toGeneralDraftPayload({
        personal,
        voucherDetails,
        expenses,
        uploadedDocuments,
        pendingLocalCount: localDocuments.length,
        declaration: declarationAccepted,
        selectedDocumentCategory: selectedCategory,
        comments,
      });
    } catch (error: unknown) {
      setDraftError(apiFailureMessage(error, 'Could not prepare draft.'));
      return;
    }

    setDraftBusy(true);
    try {
      const saved = await session.client.post(
        '/requests/general-reimbursement/draft',
        payload,
        decodePersistedReimbursementClaim,
        activeDraftId ? { draftId: activeDraftId } : undefined,
      );
      setSavedClaim({
        id: saved.id,
        trackingNumber: saved.trackingNumber,
        totalAmount: saved.totalAmount,
      });
      setUploadedDocuments((current) =>
        current.map((doc) => ({ ...doc, attachedToClaim: true })),
      );
      setDraftMessage(
        correctionMode
          ? `Corrections saved (${saved.trackingNumber}) · Server total: ${formatLkrAmount(saved.totalAmount)}`
          : `Draft saved (${saved.trackingNumber}) · Server total: ${formatLkrAmount(saved.totalAmount)}`,
      );
    } catch (error: unknown) {
      setDraftError(apiFailureMessage(error, 'Could not save the draft.'));
    } finally {
      setDraftBusy(false);
    }
  }

  async function submitApplication() {
    if (!session.client || submitLock.current || submitBusy) return;
    setSubmitError('');
    setPersonalAttempted(true);
    setVoucherAttempted(true);
    if (
      !personal.fullName.trim() ||
      !personal.designation.trim() ||
      !personal.department.trim() ||
      !personal.staffId.trim()
    ) {
      setSubmitError(
        'Complete all required personal information fields before submitting.',
      );
      return;
    }

    const voucherError = validateGeneralVoucherDetails(voucherDetails);
    if (voucherError) {
      setSubmitError(voucherError);
      return;
    }

    let payload;
    try {
      payload = toGeneralSubmitPayload({
        personal,
        voucherDetails,
        expenses,
        uploadedDocuments,
        pendingLocalCount: localDocuments.length,
        declaration: declarationAccepted,
        comments,
      });
    } catch (error: unknown) {
      setSubmitError(apiFailureMessage(error, 'Could not submit the claim.'));
      return;
    }

    submitLock.current = true;
    setSubmitBusy(true);
    try {
      if (correctionMode) {
        if (!activeDraftId) {
          setSubmitError('A valid returned claim identifier is required to resubmit.');
          return;
        }
        const draftPayload = toGeneralDraftPayload({
          personal,
          voucherDetails,
          expenses,
          uploadedDocuments,
          pendingLocalCount: localDocuments.length,
          declaration: declarationAccepted,
          selectedDocumentCategory: selectedCategory,
          comments,
        });
        await session.client.post(
          '/requests/general-reimbursement/draft',
          draftPayload,
          decodePersistedReimbursementClaim,
          { draftId: activeDraftId },
        );
        const resubmitted = await session.client.post(
          `/requests/${encodeURIComponent(activeDraftId)}/actions`,
          {
            action: 'RESUBMIT',
            ...(comments.trim() ? { comments: comments.trim() } : {}),
          },
          decodeSubmittedReimbursementClaim,
        );
        navigate(`/requests/${encodeURIComponent(resubmitted.id)}`, {
          state: {
            claimKind: 'general-reimbursement',
            resubmissionConfirmed: {
              trackingNumber: resubmitted.trackingNumber,
              totalAmount: resubmitted.totalAmount,
            },
          },
        });
        return;
      }

      const submitted = await session.client.post(
        '/requests/general-reimbursement/submit',
        payload,
        decodeSubmittedReimbursementClaim,
        activeDraftId ? { draftId: activeDraftId } : undefined,
      );
      navigate(`/requests/${encodeURIComponent(submitted.id)}`, {
        state: {
          claimKind: 'general-reimbursement',
          submissionConfirmed: {
            trackingNumber: submitted.trackingNumber,
            totalAmount: submitted.totalAmount,
          },
        },
      });
    } catch (error: unknown) {
      setSubmitError(
        apiFailureMessage(
          error,
          correctionMode
            ? 'Could not resubmit the claim.'
            : 'Could not submit the claim.',
        ),
      );
    } finally {
      submitLock.current = false;
      setSubmitBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to={
            correctionMode && validQueryCorrectionId
              ? `/requests/${encodeURIComponent(validQueryCorrectionId)}`
              : '/requests/new'
          }
          className="inline-block text-sm font-semibold text-action underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
        >
          {correctionMode && validQueryCorrectionId
            ? '← Back to application details'
            : '← Choose application type'}
        </Link>
        {savedClaim && (
          <p className="text-sm font-semibold text-muted">
            {correctionMode ? 'Correction reference' : 'Draft reference'}:{' '}
            {savedClaim.trackingNumber}
          </p>
        )}
      </div>

      <header className="space-y-2">
        <h1 className="text-3xl font-bold text-brand">General reimbursement</h1>
        <p className="text-sm text-muted">
          Claim reimbursement for approved faculty, travel, stationery, or
          operational expenses.
        </p>
      </header>

      {!session.client && (
        <Alert title="Sign-in required to save or submit" tone="info">
          Sign in as a lecturer to save drafts, upload supporting documents, and
          submit your reimbursement claim.
        </Alert>
      )}

      {draftBusy && loadClaimId && !savedClaim && (
        <Card>
          <Skeleton
            label={
              correctionMode ? 'Loading returned claim' : 'Loading saved draft'
            }
          />
        </Card>
      )}

      {draftMessage && (
        <div
          role="status"
          className="rounded-control border border-success bg-teal-50 p-4 text-sm font-semibold text-brand"
        >
          {draftMessage}
        </div>
      )}

      {draftError && (
        <Alert title="Draft could not be saved or loaded" tone="danger" urgent>
          <p>{draftError}</p>
        </Alert>
      )}

      {submitError && (
        <Alert title="Claim could not be submitted" tone="danger" urgent>
          <p>{submitError}</p>
        </Alert>
      )}

      <ol
        aria-label="Application progress"
        className="grid grid-cols-2 gap-2 md:grid-cols-4"
      >
        {steps.map((label, index) => {
          const number = index + 1;
          const active = number === step;
          return (
            <li
              key={label}
              aria-current={active ? 'step' : undefined}
              className={`flex min-h-14 items-center rounded-control px-3 py-3 text-xs font-semibold ${active ? 'bg-brand text-white' : 'bg-white text-slate-600'}`}
            >
              <span className="mr-2">{number}</span>
              <span>{label}</span>
            </li>
          );
        })}
      </ol>

      {step === 1 && (
        <ReimbursementPersonalStep
          idPrefix="general-reimbursement"
          personal={personal}
          errors={personalErrors}
          profileAvailable={Boolean(loadedProfile || session.user)}
          designations={designations}
          departments={departments}
          staffMembers={staffMembers}
          onChange={changePersonal}
          referenceTitlePlaceholder="e.g., Galle to Jaffna Travel Expenses"
          nextStepsSummary="Step 2: Expense details · Step 3: Supporting documents · Step 4: Review and submit"
        />
      )}

      {step === 2 && (
        <Card className="space-y-8">
          <fieldset className="min-w-0">
            <legend className="text-xl font-bold text-brand">
              Voucher &amp; Claim Details
            </legend>
            <div className="mt-2 space-y-5">
              <p className="text-sm text-muted">
                Enter the financial year, accounting vote details, overall
                description, and payee for this reimbursement claim.
              </p>
              <div className="grid gap-5 md:grid-cols-2">
                <SelectableInput
                  id="general-reimbursement-financial-year"
                  label="Financial year"
                  required
                  maxLength={50}
                  value={voucherDetails.financialYear}
                  options={financialYearOptions}
                  placeholder="Select or enter financial year (e.g., 2026)"
                  {...(voucherErrors.financialYear
                    ? { error: voucherErrors.financialYear }
                    : {})}
                  onChange={(val) => changeVoucherDetail('financialYear', val)}
                />
                <Input
                  id="general-reimbursement-programme"
                  label="Programme"
                  required
                  maxLength={200}
                  placeholder="e.g., 02 — Academic & Teaching"
                  value={voucherDetails.programme}
                  {...(voucherErrors.programme
                    ? { error: voucherErrors.programme }
                    : {})}
                  onChange={(event) =>
                    changeVoucherDetail('programme', event.target.value)
                  }
                />
                <Input
                  id="general-reimbursement-expenditure-item"
                  label="Expenditure item"
                  required
                  maxLength={200}
                  placeholder="e.g., 1201 — Stationery & Office Requisites"
                  hint="Object code or vote item for this expenditure."
                  value={voucherDetails.expenditureItem}
                  {...(voucherErrors.expenditureItem
                    ? { error: voucherErrors.expenditureItem }
                    : {})}
                  onChange={(event) =>
                    changeVoucherDetail('expenditureItem', event.target.value)
                  }
                />
                <Input
                  id="general-reimbursement-project"
                  label="Project"
                  required
                  maxLength={200}
                  placeholder="e.g., Faculty of Engineering / Research Grant"
                  value={voucherDetails.project}
                  {...(voucherErrors.project
                    ? { error: voucherErrors.project }
                    : {})}
                  onChange={(event) =>
                    changeVoucherDetail('project', event.target.value)
                  }
                />
                <div className="md:col-span-2">
                  <Textarea
                    id="general-reimbursement-description"
                    label="Description"
                    required
                    rows={3}
                    maxLength={1000}
                    placeholder="Enter overall details or purpose of this reimbursement claim"
                    value={voucherDetails.description}
                    {...(voucherErrors.description
                      ? { error: voucherErrors.description }
                      : {})}
                    onChange={(event) =>
                      changeVoucherDetail('description', event.target.value)
                    }
                  />
                </div>
              </div>
            </div>
          </fieldset>

          <section className="space-y-5 border-t border-border pt-6">
            <div className="space-y-2">
              <h2 className="text-xl font-bold text-brand">
                Expense Particulars
              </h2>
              <p className="text-sm text-muted">
                Add each expense item claimed for reimbursement. The backend
                verifies and computes the authoritative total on save and
                submit.
              </p>
            </div>
            {expenseError && (
              <Alert title="Check expense entries" tone="danger" urgent>
                <p>{expenseError}</p>
              </Alert>
            )}
            <Table caption="General reimbursement expense entries">
              <thead className="hidden md:table-header-group">
                <tr>
                  <TableHead className="md:w-36">Date</TableHead>
                  <TableHead className="md:w-64">
                    Expense particulars / description
                  </TableHead>
                  <TableHead className="md:w-44">Category</TableHead>
                  <TableHead className="md:w-32">Receipt / Ref</TableHead>
                  <TableHead className="md:w-36">Amount (LKR)</TableHead>
                  <TableHead className="md:w-14">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </tr>
              </thead>
              <tbody className="block space-y-3 md:table-row-group md:space-y-0">
                {expenses.map((expense, index) => (
                  <tr
                    key={expense.id}
                    className="block rounded-control bg-canvas p-3 md:table-row md:bg-transparent md:p-0"
                  >
                    <TableCell className="block p-2 md:table-cell">
                      <label
                        htmlFor={`expense-date-${expense.id}`}
                        className="mb-2 block text-xs font-semibold text-ink md:sr-only md:mb-0"
                      >
                        Date for expense entry {index + 1}
                      </label>
                      <input
                        id={`expense-date-${expense.id}`}
                        type="date"
                        value={expense.date}
                        className="field-control min-w-0 text-sm"
                        onChange={(event) =>
                          changeExpense(expense.id, 'date', event.target.value)
                        }
                      />
                    </TableCell>
                    <TableCell className="block p-2 md:table-cell">
                      <label
                        htmlFor={`expense-description-${expense.id}`}
                        className="mb-2 block text-xs font-semibold text-ink md:sr-only md:mb-0"
                      >
                        Expense description for entry {index + 1}
                      </label>
                      <input
                        id={`expense-description-${expense.id}`}
                        type="text"
                        value={expense.description}
                        placeholder="Enter expense description"
                        className="field-control min-w-0 text-sm"
                        onChange={(event) =>
                          changeExpense(
                            expense.id,
                            'description',
                            event.target.value,
                          )
                        }
                      />
                    </TableCell>
                    <TableCell className="block p-2 md:table-cell">
                      <label
                        htmlFor={`expense-category-${expense.id}`}
                        className="mb-2 block text-xs font-semibold text-ink md:sr-only md:mb-0"
                      >
                        Category for expense entry {index + 1}
                      </label>
                      <select
                        id={`expense-category-${expense.id}`}
                        value={expense.category}
                        className="field-control min-w-0 text-sm"
                        onChange={(event) =>
                          changeExpense(
                            expense.id,
                            'category',
                            event.target.value,
                          )
                        }
                      >
                        <option value="">Select category (optional)</option>
                        {expenseCategories.map((category) => (
                          <option key={category} value={category}>
                            {category}
                          </option>
                        ))}
                        {expense.category &&
                          !expenseCategories.includes(expense.category) && (
                            <option value={expense.category}>
                              {expense.category}
                            </option>
                          )}
                      </select>
                    </TableCell>
                    <TableCell className="block p-2 md:table-cell">
                      <label
                        htmlFor={`expense-receipt-${expense.id}`}
                        className="mb-2 block text-xs font-semibold text-ink md:sr-only md:mb-0"
                      >
                        Receipt or invoice number for expense entry {index + 1}
                      </label>
                      <input
                        id={`expense-receipt-${expense.id}`}
                        type="text"
                        value={expense.receiptNumber}
                        placeholder="Optional ref"
                        className="field-control min-w-0 text-sm"
                        onChange={(event) =>
                          changeExpense(
                            expense.id,
                            'receiptNumber',
                            event.target.value,
                          )
                        }
                      />
                    </TableCell>
                    <TableCell className="block p-2 md:table-cell">
                      <label
                        htmlFor={`expense-amount-${expense.id}`}
                        className="mb-2 block text-xs font-semibold text-ink md:sr-only md:mb-0"
                      >
                        Amount (LKR) for expense entry {index + 1}
                      </label>
                      <input
                        id={`expense-amount-${expense.id}`}
                        type="number"
                        min="0"
                        step="0.01"
                        inputMode="decimal"
                        value={expense.amount}
                        placeholder="0.00"
                        className="field-control min-w-0 text-sm"
                        onChange={(event) =>
                          changeExpense(
                            expense.id,
                            'amount',
                            event.target.value,
                          )
                        }
                      />
                    </TableCell>
                    <TableCell className="flex justify-end p-2 md:table-cell md:text-center">
                      <Button
                        variant="ghost"
                        className="min-h-10 px-2 text-danger"
                        aria-label={`Remove expense entry ${index + 1}`}
                        onClick={() => removeExpense(expense.id)}
                      >
                        ×
                      </Button>
                    </TableCell>
                  </tr>
                ))}
              </tbody>
            </Table>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <Button
                variant="primary"
                className="min-h-9 px-3 py-2 text-xs"
                onClick={addExpense}
              >
                + Add expense row
              </Button>
              <div className="flex min-h-14 items-center justify-between gap-5 rounded-control bg-success-subtle px-4 py-3 text-success-ink sm:min-w-80">
                <span className="text-xs font-bold uppercase tracking-wide">
                  Claimed total (entry sum)
                </span>
                <output
                  aria-live="polite"
                  className="text-lg font-bold tabular-nums"
                >
                  {formatLkrCents(totalCents)}
                </output>
              </div>
            </div>
          </section>
        </Card>
      )}

      {step === 3 && (
        <div className="space-y-4">
          {documentError && (
            <Alert title="Supporting document required" tone="danger" urgent>
              <p>{documentError}</p>
            </Alert>
          )}
          <ReimbursementDocumentsStep
            idPrefix="general-reimbursement"
            categories={documentCategories}
            selectedCategory={selectedCategory}
            onCategoryChange={setSelectedCategory}
            localDocuments={localDocuments}
            uploadedDocuments={uploadedDocuments}
            fileErrors={fileErrors}
            uploadStatus={uploadStatus}
            uploadErrors={uploadErrors}
            uploadsEnabled={Boolean(session.client)}
            onSelectFiles={selectFiles}
            onUpload={(doc) => {
              void uploadDocument(doc);
            }}
            onRemoveLocal={removeLocalDocument}
            onRemoveUploaded={removeUploadedDocument}
          />
        </div>
      )}

      {step === 4 && (
        <div className="space-y-4">
          <header>
            <h2 className="text-2xl font-bold text-brand">Review & Submit</h2>
            <p className="mt-1 text-sm text-muted">
              General reimbursement · Step 4 of 4 · Routed to Head of Department
              on submission
            </p>
          </header>
          <Card className="space-y-4">
            <SectionHeading number={1}>
              Personal & Application Information
            </SectionHeading>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <SummaryValue label="Applicant" value={personal.fullName} />
              <SummaryValue label="Designation" value={personal.designation} />
              <SummaryValue label="Department" value={personal.department} />
              <SummaryValue label="Staff ID" value={personal.staffId} />
              <SummaryValue
                label="My Reference Title"
                value={personal.referenceTitle}
              />
            </dl>
          </Card>
          <Card className="space-y-4">
            <SectionHeading number={2}>
              Claim &amp; Expense Particulars
            </SectionHeading>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <SummaryValue
                label="Financial year"
                value={voucherDetails.financialYear}
              />
              <SummaryValue
                label="Programme"
                value={voucherDetails.programme}
              />
              <SummaryValue
                label="Expenditure item"
                value={voucherDetails.expenditureItem}
              />
              <SummaryValue label="Project" value={voucherDetails.project} />
              <div className="min-w-0 sm:col-span-2">
                <dt className="text-sm text-muted">Description</dt>
                <dd className="mt-1 whitespace-pre-wrap break-words text-ink">
                  {voucherDetails.description || 'Not provided'}
                </dd>
              </div>
            </dl>
            <div className="space-y-3 border-t border-border pt-4">
              <p className="text-sm">
                Expense entries: {expenses.length}{' '}
                <span aria-hidden="true">·</span> Claimed total (entry sum):{' '}
                <strong>{formatLkrCents(totalCents)}</strong>
              </p>
              <ul className="space-y-2 text-sm">
                {expenses.map((expense, index) => (
                  <li
                    key={expense.id}
                    className="break-words border-t border-border pt-2"
                  >
                    <span className="font-semibold">Entry {index + 1}</span>
                    {' · '}
                    {expense.date || 'Date not entered'}
                    {' · '}
                    {expense.description || 'Description not entered'}
                    {expense.category ? ` · ${expense.category}` : ''}
                    {expense.receiptNumber
                      ? ` · Ref ${expense.receiptNumber}`
                      : ''}
                    {' · '}
                    {expense.amount
                      ? formatLkrCents(amountInCents(expense.amount))
                      : 'Amount not entered'}
                  </li>
                ))}
              </ul>
            </div>
          </Card>
          <Card className="space-y-4">
            <SectionHeading number={3}>Supporting Documents</SectionHeading>
            <p className="text-sm text-muted">
              Uploaded: {uploadedDocuments.length} file
              {uploadedDocuments.length === 1 ? '' : 's'}
              {localDocuments.length > 0
                ? ` · ${localDocuments.length} local file${localDocuments.length === 1 ? '' : 's'} not yet uploaded`
                : ''}
            </p>
            {uploadedDocuments.length > 0 && (
              <ul className="list-disc space-y-1 pl-5 text-sm">
                {uploadedDocuments.map((doc) => (
                  <li key={doc.url} className="break-all">
                    {doc.name}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card className="space-y-4">
            <Textarea
              id="general-reimbursement-comments"
              label="Applicant remarks (optional)"
              value={comments}
              rows={3}
              onChange={(event) => setComments(event.target.value)}
            />
            <h3 className="font-bold text-brand">Declaration</h3>
            <Checkbox
              id="general-reimbursement-declaration"
              label="I declare that the information provided is accurate and supported by valid documents."
              checked={declarationAccepted}
              onChange={(event) => setDeclarationAccepted(event.target.checked)}
            />
          </Card>
        </div>
      )}

      <div className="flex flex-col gap-3 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-3">
          {step > 1 && (
            <Button
              variant="ghost"
              disabled={submitBusy}
              onClick={step === 4 ? () => setStep(1) : previousStep}
            >
              {step === 4 ? '← Back to edit' : '← Previous'}
            </Button>
          )}
          <Button
            variant="secondary"
            pending={draftBusy}
            disabled={!canPersist || submitBusy}
            onClick={() => {
              void saveDraft();
            }}
          >
            {correctionMode ? 'Save corrections' : 'Save draft'}
          </Button>
        </div>
        {step < 4 ? (
          <Button
            className="sm:min-w-44"
            onClick={nextStep}
            aria-label={step === 1 ? 'Next: Claim details' : 'Continue'}
          >
            {step === 1 ? 'Next: Claim details →' : 'Continue →'}
          </Button>
        ) : (
          <Button
            variant="success"
            pending={submitBusy}
            disabled={
              !canPersist ||
              !declarationAccepted ||
              uploadedDocuments.length === 0 ||
              localDocuments.length > 0
            }
            onClick={() => {
              void submitApplication();
            }}
          >
            {correctionMode
              ? 'Resubmit Application →'
              : 'Submit Application →'}
          </Button>
        )}
      </div>
    </div>
  );
}
