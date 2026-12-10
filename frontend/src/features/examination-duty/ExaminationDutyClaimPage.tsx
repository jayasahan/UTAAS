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
  DEFAULT_DUTY_TYPES,
  DEFAULT_EXAM_DUTY_DOCUMENT_CATEGORIES,
  DEFAULT_EXAM_DUTY_FINANCIAL_YEARS,
  DEFAULT_EXAM_TYPES,
  DEFAULT_SERVICE_ROLES,
  decodeExaminationDutyOptions,
  emptyServiceDetails,
  newDutyEntry,
  restoreExamDutyFormData,
  toExamDutyDraftPayload,
  toExamDutySubmitPayload,
  validateExaminationDutyRows,
  validateExaminationDutyServiceDetails,
  type ExaminationDutyEntry,
  type ExaminationDutyServiceDetails,
} from './persistence';

type StepNumber = 1 | 2 | 3 | 4;

const steps = [
  'Personal & Application',
  'Duty & Payment Details',
  'Supporting Documents',
  'Review & Submit',
] as const;

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function ExaminationDutyClaimPage() {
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
    session.client ? '/requests/examination-duty/options/form-dropdowns' : null,
    decodeExaminationDutyOptions,
  );

  const [step, setStep] = useState<StepNumber>(1);
  const [personalOverrides, setPersonalOverrides] = useState<
    Partial<PersonalInfo>
  >({});
  const [serviceDetails, setServiceDetails] =
    useState<ExaminationDutyServiceDetails>(emptyServiceDetails);
  const [duties, setDuties] = useState<ExaminationDutyEntry[]>([
    newDutyEntry(1),
  ]);
  const [selectedCategory, setSelectedCategory] =
    useState<string>('APPOINTMENT_LETTER');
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
  const [serviceAttempted, setServiceAttempted] = useState(false);
  const [dutyError, setDutyError] = useState('');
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

  const nextDutyId = useRef(2);
  const nextFileId = useRef(1);
  const loadedDraftId = useRef('');
  const uploadLocks = useRef(new Set<string>());
  const submitLock = useRef(false);

  const options = dropdownOptions.data;
  const designations = options?.designations ?? DEFAULT_DESIGNATIONS;
  const departments = options?.departments ?? DEFAULT_DEPARTMENTS;
  const staffMembers = options?.staffMembers ?? DEFAULT_STAFF_MEMBERS;
  const financialYears =
    options?.financialYears ?? DEFAULT_EXAM_DUTY_FINANCIAL_YEARS;
  const examTypes = options?.examTypes ?? DEFAULT_EXAM_TYPES;
  const serviceRoles = options?.serviceRoles ?? DEFAULT_SERVICE_ROLES;
  const dutyTypes = options?.dutyTypes ?? DEFAULT_DUTY_TYPES;
  const documentCategories =
    options?.documentCategories ?? DEFAULT_EXAM_DUTY_DOCUMENT_CATEGORIES;
  const allowedDocCategoryValues = documentCategories.map((c) => c.value);
  const financialYearOptions = [
    ...financialYears.map((year) => ({ value: year, label: year })),
    ...(serviceDetails.financialYear &&
    !financialYears.includes(serviceDetails.financialYear)
      ? [
          {
            value: serviceDetails.financialYear,
            label: serviceDetails.financialYear,
          },
        ]
      : []),
  ];
  const examinationOptions = [
    ...examTypes.map((type) => ({ value: type, label: type })),
    ...(serviceDetails.examination &&
    !examTypes.includes(serviceDetails.examination)
      ? [
          {
            value: serviceDetails.examination,
            label: serviceDetails.examination,
          },
        ]
      : []),
  ];
  const serviceRoleOptions = [
    ...serviceRoles.map((role) => ({ value: role, label: role })),
    ...(serviceDetails.dutyPerformed &&
    !serviceRoles.includes(serviceDetails.dutyPerformed)
      ? [
          {
            value: serviceDetails.dutyPerformed,
            label: serviceDetails.dutyPerformed,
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
    ...(personalOverrides.address !== undefined
      ? { address: personalOverrides.address }
      : {}),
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
        `/requests/examination-duty/${encodeURIComponent(loadClaimId)}`,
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
        const restored = restoreExamDutyFormData(claim.formData);
        setPersonalOverrides(restored.personal);
        setServiceDetails(restored.serviceDetails);
        setDuties(restored.duties);
        nextDutyId.current = restored.duties.length + 1;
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

  const totalCents = duties.reduce(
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

  const serviceErrors = {
    financialYear:
      serviceAttempted && !serviceDetails.financialYear.trim()
        ? 'Enter the financial year.'
        : undefined,
    position:
      serviceAttempted && !serviceDetails.position.trim()
        ? 'Enter the position.'
        : undefined,
    examination:
      serviceAttempted && !serviceDetails.examination.trim()
        ? 'Enter the examination.'
        : undefined,
    examinationCentreHall:
      serviceAttempted && !serviceDetails.examinationCentreHall.trim()
        ? 'Enter the examination centre / hall.'
        : undefined,
    dutyPerformed:
      serviceAttempted && !serviceDetails.dutyPerformed.trim()
        ? 'Enter the examination duty performed.'
        : undefined,
  };

  function changePersonal(key: keyof PersonalInfo, value: string) {
    setPersonalOverrides((current) => ({ ...current, [key]: value }));
    setDeclarationAccepted(false);
  }

  function changeServiceDetail(
    key: keyof ExaminationDutyServiceDetails,
    value: string,
  ) {
    setServiceDetails((current) => ({ ...current, [key]: value }));
    setDeclarationAccepted(false);
  }

  function changeDuty(
    id: number,
    key: keyof Omit<ExaminationDutyEntry, 'id'>,
    value: string,
  ) {
    setDuties((current) =>
      current.map((duty) =>
        duty.id === id ? { ...duty, [key]: value } : duty,
      ),
    );
    setDutyError('');
    setDeclarationAccepted(false);
  }

  function addDuty() {
    const id = nextDutyId.current++;
    setDuties((current) => [...current, newDutyEntry(id)]);
    setDutyError('');
    setDeclarationAccepted(false);
  }

  function removeDuty(id: number) {
    setDuties((current) => {
      if (current.length === 1) return [newDutyEntry(nextDutyId.current++)];
      return current.filter((duty) => duty.id !== id);
    });
    setDutyError('');
    setDeclarationAccepted(false);
  }

  function selectFiles(files: File[]) {
    if (!files.length) return;
    const result = validateSelectedFiles(
      files,
      localDocuments.length + uploadedDocuments.length,
      selectedCategory,
      () => `local-duty-doc-${nextFileId.current++}`,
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
        { id: 'examination-duty-name', value: personal.fullName },
        { id: 'examination-duty-designation', value: personal.designation },
        { id: 'examination-duty-department', value: personal.department },
        { id: 'examination-duty-staff-id', value: personal.staffId },
      ].find(({ value }) => !value.trim());
      if (firstMissing) {
        document.getElementById(firstMissing.id)?.focus();
        return;
      }
    }
    if (step === 2) {
      setServiceAttempted(true);
      const firstMissingService = [
        {
          id: 'examination-duty-financial-year',
          value: serviceDetails.financialYear,
        },
        {
          id: 'examination-duty-position',
          value: serviceDetails.position,
        },
        {
          id: 'examination-duty-examination',
          value: serviceDetails.examination,
        },
        {
          id: 'examination-duty-centre-hall',
          value: serviceDetails.examinationCentreHall,
        },
        {
          id: 'examination-duty-performed',
          value: serviceDetails.dutyPerformed,
        },
      ].find(({ value }) => !value.trim());
      if (firstMissingService) {
        document.getElementById(firstMissingService.id)?.focus();
        return;
      }

      const validationMessage = validateExaminationDutyRows(duties);
      if (validationMessage) {
        setDutyError(validationMessage);
        return;
      }
      setDutyError('');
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
      payload = toExamDutyDraftPayload({
        personal,
        serviceDetails,
        duties,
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
        '/requests/examination-duty/draft',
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
    setServiceAttempted(true);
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

    const serviceError = validateExaminationDutyServiceDetails(serviceDetails);
    if (serviceError) {
      setSubmitError(serviceError);
      return;
    }

    let payload;
    try {
      payload = toExamDutySubmitPayload({
        personal,
        serviceDetails,
        duties,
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
        const draftPayload = toExamDutyDraftPayload({
          personal,
          serviceDetails,
          duties,
          uploadedDocuments,
          pendingLocalCount: localDocuments.length,
          declaration: declarationAccepted,
          selectedDocumentCategory: selectedCategory,
          comments,
        });
        await session.client.post(
          '/requests/examination-duty/draft',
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
            claimKind: 'examination-duty',
            resubmissionConfirmed: {
              trackingNumber: resubmitted.trackingNumber,
              totalAmount: resubmitted.totalAmount,
            },
          },
        });
        return;
      }

      const submitted = await session.client.post(
        '/requests/examination-duty/submit',
        payload,
        decodeSubmittedReimbursementClaim,
        activeDraftId ? { draftId: activeDraftId } : undefined,
      );
      navigate(`/requests/${encodeURIComponent(submitted.id)}`, {
        state: {
          claimKind: 'examination-duty',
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
        <h1 className="text-3xl font-bold text-brand">
          Examination duty reimbursement
        </h1>
        <p className="text-sm text-muted">
          Claim remuneration for invigilation, hall supervision, and examination
          duty sessions.
        </p>
      </header>

      {!session.client && (
        <Alert title="Sign-in required to save or submit" tone="info">
          Sign in as a lecturer to save drafts, upload supporting documents, and
          submit your examination duty claim.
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
          idPrefix="examination-duty"
          personal={personal}
          errors={personalErrors}
          profileAvailable={Boolean(loadedProfile || session.user)}
          designations={designations}
          departments={departments}
          staffMembers={staffMembers}
          onChange={changePersonal}
          showAddress
          referenceTitlePlaceholder="e.g., Semester 5 Exam Invigilation"
          nextStepsSummary="Step 2: Duty and payment details · Step 3: Supporting documents · Step 4: Review and submit"
        />
      )}

      {step === 2 && (
        <Card className="space-y-8">
          <fieldset className="min-w-0">
            <legend className="text-xl font-bold text-brand">
              Examination Service Details
            </legend>
            <div className="mt-2 space-y-5">
              <p className="text-sm text-muted">
                Enter the financial year, position, and examination service
                record (Hall Supervisor, Invigilator, Hall Attendant, Laboratory
                Technician, Laboratory Attendant, or Laboratory Labourer).
              </p>
              <div className="grid gap-5 md:grid-cols-2">
                <SelectableInput
                  id="examination-duty-financial-year"
                  label="Financial year"
                  required
                  maxLength={50}
                  value={serviceDetails.financialYear}
                  options={financialYearOptions}
                  placeholder="Select or enter financial year (e.g., 2026)"
                  {...(serviceErrors.financialYear
                    ? { error: serviceErrors.financialYear }
                    : {})}
                  onChange={(val) => changeServiceDetail('financialYear', val)}
                />
                <Input
                  id="examination-duty-position"
                  label="Position"
                  required
                  maxLength={150}
                  placeholder="e.g., Senior Lecturer, Technical Officer, Assistant Manager"
                  value={serviceDetails.position}
                  {...(serviceErrors.position
                    ? { error: serviceErrors.position }
                    : {})}
                  onChange={(event) =>
                    changeServiceDetail('position', event.target.value)
                  }
                />
                <div className="md:col-span-2">
                  <SelectableInput
                    id="examination-duty-examination"
                    label="Examination"
                    required
                    maxLength={200}
                    value={serviceDetails.examination}
                    options={examinationOptions}
                    placeholder="Select or enter examination (e.g., End Semester Examination — Semester 5)"
                    {...(serviceErrors.examination
                      ? { error: serviceErrors.examination }
                      : {})}
                    onChange={(val) => changeServiceDetail('examination', val)}
                  />
                </div>
                <Input
                  id="examination-duty-centre-hall"
                  label="Examination centre / hall"
                  required
                  maxLength={200}
                  placeholder="e.g., Faculty of Engineering — Hall A"
                  value={serviceDetails.examinationCentreHall}
                  {...(serviceErrors.examinationCentreHall
                    ? { error: serviceErrors.examinationCentreHall }
                    : {})}
                  onChange={(event) =>
                    changeServiceDetail(
                      'examinationCentreHall',
                      event.target.value,
                    )
                  }
                />
                <SelectableInput
                  id="examination-duty-performed"
                  label="Examination duty performed"
                  required
                  maxLength={200}
                  value={serviceDetails.dutyPerformed}
                  options={serviceRoleOptions}
                  placeholder="Select or enter examination duty performed"
                  {...(serviceErrors.dutyPerformed
                    ? { error: serviceErrors.dutyPerformed }
                    : {})}
                  onChange={(val) => changeServiceDetail('dutyPerformed', val)}
                />
              </div>
            </div>
          </fieldset>

          <section className="space-y-5 border-t border-border pt-6">
            <div className="space-y-2">
              <h2 className="text-xl font-bold text-brand">
                Examination Duty Particulars
              </h2>
              <p className="text-sm text-muted">
                Enter one duty per row with start and end times. The backend
                verifies time ranges and computes the authoritative total on
                save and submit.
              </p>
            </div>
            {dutyError && (
              <Alert title="Check duty entries" tone="danger" urgent>
                <p>{dutyError}</p>
              </Alert>
            )}
            <Table caption="Examination duty entries">
              <thead className="hidden md:table-header-group">
                <tr>
                  <TableHead rowSpan={2} className="md:w-32 md:align-middle">
                    Date
                  </TableHead>
                  <TableHead
                    colSpan={3}
                    scope="colgroup"
                    className="text-center"
                  >
                    Examination duty / time
                  </TableHead>
                  <TableHead className="text-center">Payment amount</TableHead>
                  <TableHead rowSpan={2} className="md:w-40 md:align-middle">
                    Duty type
                  </TableHead>
                  <TableHead rowSpan={2} className="md:w-44 md:align-middle">
                    Remarks / reference
                  </TableHead>
                  <TableHead rowSpan={2} className="md:w-14 md:align-middle">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </tr>
                <tr>
                  <TableHead className="md:w-40">Duty</TableHead>
                  <TableHead className="md:w-24">Start</TableHead>
                  <TableHead className="md:w-24">End</TableHead>
                  <TableHead className="md:w-32">LKR</TableHead>
                </tr>
              </thead>
              <tbody className="block space-y-3 md:table-row-group md:space-y-0">
                {duties.map((duty, index) => (
                  <tr
                    key={duty.id}
                    className="block rounded-control bg-canvas p-3 md:table-row md:bg-transparent md:p-0"
                  >
                    <TableCell className="block p-2 md:table-cell">
                      <label
                        htmlFor={`duty-date-${duty.id}`}
                        className="mb-2 block text-xs font-semibold text-ink md:sr-only md:mb-0"
                      >
                        Date for duty entry {index + 1}
                      </label>
                      <input
                        id={`duty-date-${duty.id}`}
                        type="date"
                        value={duty.date}
                        className="field-control min-w-0 text-sm"
                        onChange={(event) =>
                          changeDuty(duty.id, 'date', event.target.value)
                        }
                      />
                    </TableCell>
                    <TableCell className="block p-2 md:table-cell">
                      <label
                        htmlFor={`duty-description-${duty.id}`}
                        className="mb-2 block text-xs font-semibold text-ink md:sr-only md:mb-0"
                      >
                        Examination duty for entry {index + 1}
                      </label>
                      <input
                        id={`duty-description-${duty.id}`}
                        type="text"
                        value={duty.duty}
                        placeholder="Enter duty"
                        className="field-control min-w-0 text-sm"
                        onChange={(event) =>
                          changeDuty(duty.id, 'duty', event.target.value)
                        }
                      />
                    </TableCell>
                    <TableCell className="block p-2 md:table-cell">
                      <label
                        htmlFor={`duty-start-${duty.id}`}
                        className="mb-2 block text-xs font-semibold text-ink md:sr-only md:mb-0"
                      >
                        Start time for duty entry {index + 1}
                      </label>
                      <input
                        id={`duty-start-${duty.id}`}
                        type="time"
                        value={duty.startTime}
                        className="field-control min-w-0 text-sm"
                        onChange={(event) =>
                          changeDuty(duty.id, 'startTime', event.target.value)
                        }
                      />
                    </TableCell>
                    <TableCell className="block p-2 md:table-cell">
                      <label
                        htmlFor={`duty-end-${duty.id}`}
                        className="mb-2 block text-xs font-semibold text-ink md:sr-only md:mb-0"
                      >
                        End time for duty entry {index + 1}
                      </label>
                      <input
                        id={`duty-end-${duty.id}`}
                        type="time"
                        value={duty.endTime}
                        className="field-control min-w-0 text-sm"
                        onChange={(event) =>
                          changeDuty(duty.id, 'endTime', event.target.value)
                        }
                      />
                    </TableCell>
                    <TableCell className="block p-2 md:table-cell">
                      <label
                        htmlFor={`duty-amount-${duty.id}`}
                        className="mb-2 block text-xs font-semibold text-ink md:sr-only md:mb-0"
                      >
                        Payment amount in LKR for duty entry {index + 1}
                      </label>
                      <input
                        id={`duty-amount-${duty.id}`}
                        type="number"
                        min="0"
                        step="0.01"
                        inputMode="decimal"
                        value={duty.amount}
                        placeholder="0.00"
                        className="field-control min-w-0 text-sm"
                        onChange={(event) =>
                          changeDuty(duty.id, 'amount', event.target.value)
                        }
                      />
                    </TableCell>
                    <TableCell className="block p-2 md:table-cell">
                      <label
                        htmlFor={`duty-type-${duty.id}`}
                        className="mb-2 block text-xs font-semibold text-ink md:sr-only md:mb-0"
                      >
                        Duty type for entry {index + 1}
                      </label>
                      <select
                        id={`duty-type-${duty.id}`}
                        value={duty.dutyType}
                        className="field-control min-w-0 text-sm"
                        onChange={(event) =>
                          changeDuty(duty.id, 'dutyType', event.target.value)
                        }
                      >
                        <option value="">Select duty type</option>
                        {dutyTypes.map((type) => (
                          <option key={type} value={type}>
                            {type}
                          </option>
                        ))}
                        {duty.dutyType &&
                          !dutyTypes.includes(duty.dutyType) && (
                            <option value={duty.dutyType}>
                              {duty.dutyType}
                            </option>
                          )}
                      </select>
                    </TableCell>
                    <TableCell className="block p-2 md:table-cell">
                      <label
                        htmlFor={`duty-remarks-${duty.id}`}
                        className="mb-2 block text-xs font-semibold text-ink md:sr-only md:mb-0"
                      >
                        Remarks or reference for duty entry {index + 1}
                      </label>
                      <input
                        id={`duty-remarks-${duty.id}`}
                        type="text"
                        value={duty.remarks}
                        placeholder="Optional remarks"
                        className="field-control min-w-0 text-sm"
                        onChange={(event) =>
                          changeDuty(duty.id, 'remarks', event.target.value)
                        }
                      />
                    </TableCell>
                    <TableCell className="flex justify-end p-2 md:table-cell md:text-center">
                      <Button
                        variant="ghost"
                        className="min-h-10 px-2 text-danger"
                        aria-label={`Remove duty entry ${index + 1}`}
                        onClick={() => removeDuty(duty.id)}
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
                onClick={addDuty}
              >
                + Add duty row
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
        <ReimbursementDocumentsStep
          idPrefix="examination-duty"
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
      )}

      {step === 4 && (
        <div className="space-y-4">
          <header>
            <h2 className="text-2xl font-bold text-brand">Review & Submit</h2>
            <p className="mt-1 text-sm text-muted">
              Examination duty reimbursement · Step 4 of 4 · Routed to Head of
              Department on submission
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
              {personal.address && (
                <SummaryValue label="Address" value={personal.address} />
              )}
              <SummaryValue
                label="My Reference Title"
                value={personal.referenceTitle}
              />
            </dl>
          </Card>
          <Card className="space-y-4">
            <SectionHeading number={2}>Duty / Payment Details</SectionHeading>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <SummaryValue
                label="Financial year"
                value={serviceDetails.financialYear}
              />
              <SummaryValue label="Position" value={serviceDetails.position} />
              <div className="min-w-0 sm:col-span-2">
                <dt className="text-sm text-muted">Examination</dt>
                <dd className="mt-1 break-words text-ink">
                  {serviceDetails.examination || 'Not provided'}
                </dd>
              </div>
              <SummaryValue
                label="Examination centre / hall"
                value={serviceDetails.examinationCentreHall}
              />
              <SummaryValue
                label="Examination duty performed"
                value={serviceDetails.dutyPerformed}
              />
            </dl>
            <div className="space-y-3 border-t border-border pt-4">
              <p className="text-sm">
                Duty entries: {duties.length} <span aria-hidden="true">·</span>{' '}
                Claimed total (entry sum):{' '}
                <strong>{formatLkrCents(totalCents)}</strong>
              </p>
              <ul className="space-y-2 text-sm">
                {duties.map((duty, index) => (
                  <li
                    key={duty.id}
                    className="break-words border-t border-border pt-2"
                  >
                    <span className="font-semibold">Entry {index + 1}</span>
                    {' · '}
                    {duty.date || 'Date not entered'}
                    {' · '}
                    {duty.duty || 'Duty not entered'}
                    {' · '}
                    {duty.startTime || 'Start not entered'}–
                    {duty.endTime || 'End not entered'}
                    {' · '}
                    {duty.amount
                      ? formatLkrCents(amountInCents(duty.amount))
                      : 'Amount not entered'}
                    {' · '}
                    {duty.dutyType || 'Duty type not entered'}
                    {duty.remarks ? ` · ${duty.remarks}` : ''}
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
              id="examination-duty-comments"
              label="Applicant remarks (optional)"
              value={comments}
              rows={3}
              onChange={(event) => setComments(event.target.value)}
            />
            <h3 className="font-bold text-brand">Declaration</h3>
            <Checkbox
              id="examination-duty-declaration"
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
            aria-label={step === 1 ? 'Next: Duty details' : 'Continue'}
          >
            {step === 1 ? 'Next: Duty details →' : 'Continue →'}
          </Button>
        ) : (
          <Button
            variant="success"
            pending={submitBusy}
            disabled={!canPersist || !declarationAccepted}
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
