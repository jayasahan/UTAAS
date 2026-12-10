import { useId, useMemo, useState } from 'react';
import type { StaffProfile } from '../../../auth/contracts';
import { record, text } from '../../../auth/contracts';
import { useSession } from '../../../auth/session';
import { Button } from '../../../components/common/Button';
import { Card } from '../../../components/common/Card';
import { Alert, Badge } from '../../../components/common/Feedback';
import { Dialog } from '../../../components/common/Dialog';
import { Input, Textarea } from '../../../components/common/FormControls';
import { ApiError } from '../../../services/apiClient';
import type { RequestStatus } from '../../requests/contracts';
import { extractCourseCode } from '../model';
import { usePaperStructure } from './usePaperStructure';
import type { ProportionDivision, StructureSelection } from './contracts';
import { PaperStructurePanel } from './PaperStructurePanel';

interface WorkflowContext {
  formData: Record<string, unknown>;
  status: RequestStatus;
  currentStageKey: string;
  applicantDepartmentCode: string | null;
  viewerProfile: StaffProfile | null;
  onUpdated: (notice?: string) => void;
}

interface CorrectionDraft {
  totalQuestions: string;
  totalMcqQuestions: string;
  totalCandidates: string;
  paperDurationHours: string;
  essayWeightPercent: string;
  mcqWeightPercent: string;
  reason: string;
}

interface SubmittedPaperSummary {
  paperType: string | null;
  essayQuestionCount: number | null;
  mcqQuestionCount: number | null;
}

const PROPORTION_PRESETS = [
  { label: '80 / 20', essay: 80, mcq: 20 },
  { label: '70 / 30', essay: 70, mcq: 30 },
  { label: '60 / 40', essay: 60, mcq: 40 },
  { label: '50 / 50', essay: 50, mcq: 50 },
  { label: '40 / 60', essay: 40, mcq: 60 },
] as const;

const dateFormat = new Intl.DateTimeFormat('en-LK', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

function safeRecord(value: unknown): Record<string, unknown> {
  return value == null ? {} : record(value);
}

function parsePercent(value: unknown): number | null {
  const parsed =
    typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value.trim())
      ? Number(value.trim())
      : value;
  return typeof parsed === 'number' &&
    Number.isFinite(parsed) &&
    parsed >= 0 &&
    parsed <= 100
    ? parsed
    : null;
}

function optionalNonNegativeNumber(value: unknown): number | null {
  if (value == null || value === '') return null;
  const parsed = typeof value === 'string' ? Number(value) : value;
  return typeof parsed === 'number' && Number.isFinite(parsed) && parsed >= 0
    ? parsed
    : null;
}

function identity(value: unknown): { courseCode: string } {
  const data = record(value);
  const structure = data.paperStructure ? record(data.paperStructure) : data;
  const code = text(structure.courseCode).trim().toUpperCase();
  return { courseCode: code };
}

function correctionResult(value: unknown): { resetClaimsCount: number } {
  const data = record(value);
  identity(data);
  if (
    typeof data.resetClaimsCount !== 'number' ||
    !Number.isInteger(data.resetClaimsCount) ||
    data.resetClaimsCount < 0
  )
    throw new Error('Invalid correction result');
  return { resetClaimsCount: data.resetClaimsCount };
}

function divisionResult(value: unknown): { courseCode: string } {
  const code = identity(value).courseCode;
  const data = record(value);
  const structure = data.paperStructure ? record(data.paperStructure) : data;
  if (
    parsePercent(structure.essayWeightPercent) === null ||
    parsePercent(structure.mcqWeightPercent) === null
  )
    throw new Error('Invalid proportion division response');
  return { courseCode: code };
}

function consensusResult(value: unknown): { status: string; message: string } {
  const data = record(value);
  identity(data.paperStructure);
  const status = text(data.status);
  if (
    ![
      'AWAITING_OTHER_EXAMINERS',
      'DISAGREED_RETURNED_TO_HOD',
      'CONSENSUS_REACHED',
    ].includes(status)
  )
    throw new Error('Invalid consensus response');
  return { status, message: text(data.message) };
}

function numberField(
  value: string,
  minimum: number,
  maximum = Number.MAX_SAFE_INTEGER,
) {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) && parsed >= minimum && parsed <= maximum
    ? parsed
    : null;
}

function findSubmittedPaperSummary(
  formData: Record<string, unknown>,
  selection: StructureSelection,
): SubmittedPaperSummary | null {
  if (!Array.isArray(formData.papers)) return null;
  const targetCode = selection.courseCode.trim().toUpperCase();
  const targetSemester = selection.semester.trim();
  let fallback: Record<string, unknown> | null = null;
  for (const entry of formData.papers) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const row = entry as Record<string, unknown>;
    const rowCode = (
      (typeof row.courseCode === 'string' && row.courseCode.trim()) ||
      (typeof row.title === 'string' ? extractCourseCode(row.title) : '')
    ).toUpperCase();
    const rowSemester =
      typeof row.semester === 'string' ? row.semester.trim() : '';
    if (rowCode === targetCode) {
      if (!targetSemester || !rowSemester || rowSemester === targetSemester) {
        fallback = row;
        break;
      }
      if (!fallback) fallback = row;
    }
  }
  if (!fallback) return null;
  const combined =
    fallback.combinedPaperConfig &&
    typeof fallback.combinedPaperConfig === 'object' &&
    !Array.isArray(fallback.combinedPaperConfig)
      ? (fallback.combinedPaperConfig as Record<string, unknown>)
      : {};
  const rawType =
    typeof fallback.paperType === 'string' && fallback.paperType.trim()
      ? fallback.paperType.trim().toUpperCase()
      : combined.isCombinedPaper === true
        ? 'COMBINED'
        : null;
  return {
    paperType: rawType,
    essayQuestionCount: optionalNonNegativeNumber(
      fallback.essayQuestionCount ?? combined.essayQuestionCount,
    ),
    mcqQuestionCount: optionalNonNegativeNumber(
      fallback.mcqQuestionCount ?? combined.mcqQuestionCount,
    ),
  };
}

function divisionBadge(status: ProportionDivision['status']) {
  if (status === 'CONSENSUS_REACHED')
    return { label: 'Consensus reached', tone: 'success' as const };
  if (status === 'DISAGREED_RETURNED_TO_HOD')
    return { label: 'Lecturer disagreed', tone: 'warning' as const };
  return { label: 'Awaiting lecturer check', tone: 'info' as const };
}

function SplitBar({
  essayPercent,
  mcqPercent,
}: {
  essayPercent: number;
  mcqPercent: number;
}) {
  const safeEssay = Math.max(0, Math.min(100, essayPercent));
  const safeMcq = Math.max(0, Math.min(100, mcqPercent));
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold">
        <span className="text-brand">Essay: {safeEssay}%</span>
        <span className="text-action">MCQ: {safeMcq}%</span>
      </div>
      <div
        className="flex h-3 w-full overflow-hidden rounded-full bg-slate-200"
        aria-hidden="true"
      >
        <div
          className="bg-brand transition-all"
          style={{ width: `${safeEssay}%` }}
        />
        <div
          className="bg-action transition-all"
          style={{ width: `${safeMcq}%` }}
        />
      </div>
    </div>
  );
}

function DivisionResponsesList({ division }: { division: ProportionDivision }) {
  if (division.responses.length === 0) {
    return (
      <p className="text-sm text-muted">
        No lecturer has responded to this proportion distribution yet.
      </p>
    );
  }
  return (
    <ul className="space-y-2">
      {division.responses.map((response) => (
        <li
          key={response.lecturerId}
          className="rounded-control border border-border bg-surface p-3 text-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-brand">
              {response.lecturerName}
            </span>
            <Badge
              tone={response.agreed ? 'success' : 'warning'}
              appearance="soft"
            >
              {response.agreed ? 'Agreed' : 'Disagreed'}
            </Badge>
          </div>
          {response.comments && (
            <p className="mt-2 text-ink">{response.comments}</p>
          )}
          <p className="mt-1 text-xs text-muted">
            {dateFormat.format(new Date(response.respondedAt))}
          </p>
        </li>
      ))}
    </ul>
  );
}

export function PaperStructureWorkflow({
  formData,
  status,
  currentStageKey,
  applicantDepartmentCode,
  viewerProfile,
  onUpdated,
}: WorkflowContext) {
  const idPrefix = useId();
  const session = useSession();
  const metadata = formData.metadata ?? formData.academic;
  const resource = usePaperStructure(session.client, metadata);
  const data = resource.data?.exists ? resource.data : null;
  const profile = viewerProfile;
  const courseCode = data?.paperStructure.courseCode ?? '';
  const departmentMatches = Boolean(
    profile?.departmentCode &&
    applicantDepartmentCode &&
    profile.departmentCode.toUpperCase() ===
      applicantDepartmentCode.toUpperCase(),
  );
  const isCurrentHod = Boolean(
    profile?.role === 'HOD' &&
    departmentMatches &&
    status === 'UNDER_REVIEW' &&
    currentStageKey === 'HEAD_OF_DEPARTMENT',
  );
  const isHodAwaitingConsensus = Boolean(
    profile?.role === 'HOD' &&
    departmentMatches &&
    status === 'UNDER_REVIEW' &&
    currentStageKey === 'LECTURER_PROPORTION_CONSENSUS',
  );
  const isHodProportionManager = isCurrentHod || isHodAwaitingConsensus;
  const isConsensusLecturer = Boolean(
    profile?.role === 'LECTURER' &&
    status === 'UNDER_REVIEW' &&
    currentStageKey === 'LECTURER_PROPORTION_CONSENSUS',
  );
  const division = data?.paperStructure.hodProportionDivision;
  const currentResponse = division?.responses.find(
    (response) => response.lecturerId === profile?.id,
  );
  const [correctionOverride, setCorrectionOverride] =
    useState<CorrectionDraft | null>(null);
  const [weightsOverride, setWeightsOverride] = useState<{
    essay: string;
    mcq: string;
    comments: string;
  } | null>(null);
  const [reviseWhileWaiting, setReviseWhileWaiting] = useState(false);
  const [disagreement, setDisagreement] = useState('');
  const [confirmCorrection, setConfirmCorrection] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const selection = useMemo(() => {
    const raw = safeRecord(metadata);
    return {
      courseCode: typeof raw.courseCode === 'string' ? raw.courseCode : '',
      academicYear:
        typeof raw.academicYear === 'string' ? raw.academicYear : '',
      semester: typeof raw.semester === 'string' ? raw.semester : '',
      examType: typeof raw.examType === 'string' ? raw.examType : '',
    } satisfies StructureSelection;
  }, [metadata]);

  const submittedPaper = useMemo(
    () => findSubmittedPaperSummary(formData, selection),
    [formData, selection],
  );

  const defaultEssayWeight =
    data != null
      ? String(Math.round(data.paperStructure.essayWeightPercent))
      : '';
  const defaultMcqWeight =
    data != null
      ? String(Math.round(data.paperStructure.mcqWeightPercent))
      : '';

  const correction = correctionOverride ?? {
    totalQuestions: String(data?.paperStructure.totalQuestions ?? ''),
    totalMcqQuestions: String(data?.paperStructure.totalMcqQuestions ?? ''),
    totalCandidates: String(data?.paperStructure.totalCandidates ?? ''),
    paperDurationHours: String(data?.paperStructure.paperDurationHours ?? ''),
    essayWeightPercent: defaultEssayWeight,
    mcqWeightPercent: defaultMcqWeight,
    reason: '',
  };
  const weights = weightsOverride ?? {
    essay: defaultEssayWeight,
    mcq: defaultMcqWeight,
    comments: '',
  };

  const editCorrection = (key: keyof CorrectionDraft, value: string) =>
    setCorrectionOverride({ ...correction, [key]: value });

  const setBalancedEssay = (value: string) => {
    const parsed = numberField(value, 0, 100);
    setWeightsOverride({
      ...weights,
      essay: value,
      mcq: parsed !== null ? String(100 - parsed) : weights.mcq,
    });
  };

  const setBalancedMcq = (value: string) => {
    const parsed = numberField(value, 0, 100);
    setWeightsOverride({
      ...weights,
      mcq: value,
      essay: parsed !== null ? String(100 - parsed) : weights.essay,
    });
  };

  const parsedEssay = numberField(weights.essay, 0, 100);
  const parsedMcq = numberField(weights.mcq, 0, 100);
  const weightSumValid =
    parsedEssay !== null &&
    parsedMcq !== null &&
    parsedEssay + parsedMcq === 100;

  async function saveCorrection() {
    const client = session.client;
    if (!client?.patch || !data) return;
    const totalQuestions = numberField(correction.totalQuestions, 1);
    const totalMcqQuestions = numberField(correction.totalMcqQuestions, 0);
    const totalCandidates = numberField(correction.totalCandidates, 1);
    const paperDurationHours = numberField(correction.paperDurationHours, 1);
    const essayWeightPercent = numberField(
      correction.essayWeightPercent,
      0,
      100,
    );
    const mcqWeightPercent = numberField(correction.mcqWeightPercent, 0, 100);
    if (
      totalQuestions === null ||
      totalMcqQuestions === null ||
      totalCandidates === null ||
      paperDurationHours === null ||
      essayWeightPercent === null ||
      mcqWeightPercent === null ||
      !correction.reason.trim()
    ) {
      setError('Enter valid structure values and a correction reason.');
      return;
    }
    if (
      data.paperStructure.paperType === 'COMBINED' &&
      essayWeightPercent + mcqWeightPercent !== 100
    ) {
      setError('Combined paper weights must total 100%.');
      return;
    }
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      const result = await client.patch(
        '/requests/paper-marking/paper-structure',
        {
          ...selection,
          paperType: data.paperStructure.paperType,
          totalQuestions,
          totalMcqQuestions,
          totalCandidates,
          paperDurationHours,
          essayWeightPercent,
          mcqWeightPercent,
          correctionReason: correction.reason.trim(),
        },
        correctionResult,
      );
      setConfirmCorrection(false);
      setCorrectionOverride(null);
      const message = `Structure corrected. ${result.resetClaimsCount} active claim(s) were reset to HOD review for re-approval.`;
      setNotice(message);
      resource.refresh();
      onUpdated(message);
    } catch (reason) {
      setError(
        reason instanceof ApiError
          ? reason.validationMessages.join(' ') || reason.message
          : 'The paper structure could not be corrected. Try again.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function setDivision() {
    const client = session.client;
    if (
      !client ||
      parsedEssay === null ||
      parsedMcq === null ||
      parsedEssay + parsedMcq !== 100
    ) {
      setError('Essay and MCQ weights must be whole numbers totaling 100%.');
      return;
    }
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      await client.post(
        '/requests/paper-marking/hod-proportion-division',
        {
          ...selection,
          essayWeightPercent: parsedEssay,
          mcqWeightPercent: parsedMcq,
          ...(weights.comments.trim()
            ? { comments: weights.comments.trim() }
            : {}),
        },
        divisionResult,
      );
      setWeightsOverride(null);
      setReviseWhileWaiting(false);
      const message = `Proportion distribution saved (Essay ${parsedEssay}% / MCQ ${parsedMcq}%) and sent to the lecturer for review.`;
      setNotice(message);
      resource.refresh();
      onUpdated(message);
    } catch (reason) {
      setError(
        reason instanceof ApiError
          ? reason.validationMessages.join(' ') || reason.message
          : 'The proportion division could not be saved. Try again.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function submitConsensus(agreed: boolean) {
    const client = session.client;
    if (!client) return;
    if (!agreed && !disagreement.trim()) {
      setError('Add a comment explaining why you disagree.');
      return;
    }
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      const result = await client.post(
        '/requests/paper-marking/proportion-consensus',
        {
          ...selection,
          agreed,
          ...(disagreement.trim() ? { comments: disagreement.trim() } : {}),
        },
        consensusResult,
      );
      setDisagreement('');
      setNotice(result.message);
      resource.refresh();
      onUpdated(result.message);
    } catch (reason) {
      setError(
        reason instanceof ApiError
          ? reason.validationMessages.join(' ') || reason.message
          : 'Your consensus response could not be recorded. Try again.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  const showLecturerConsensusCard = Boolean(
    isConsensusLecturer &&
    data &&
    division &&
    division.status !== 'CONSENSUS_REACHED',
  );
  const showHodProportionCard = Boolean(isHodProportionManager && data);
  const showStandaloneDivisionSummary = Boolean(
    division && !showHodProportionCard && !showLecturerConsensusCard,
  );
  const showProportionEditor =
    isCurrentHod || (isHodAwaitingConsensus && reviseWhileWaiting);

  const displayedEssayQuestions =
    submittedPaper?.essayQuestionCount ??
    (data?.paperStructure.paperType === 'COMBINED'
      ? Math.max(
          0,
          data.paperStructure.totalQuestions -
            data.paperStructure.totalMcqQuestions,
        )
      : data?.paperStructure.paperType === 'MCQ'
        ? 0
        : (data?.paperStructure.totalQuestions ?? null));
  const displayedMcqQuestions =
    submittedPaper?.mcqQuestionCount ??
    data?.paperStructure.totalMcqQuestions ??
    null;

  return (
    <section className="space-y-4" aria-label="Paper structure decisions">
      {error && (
        <Alert title="Paper structure action failed" tone="danger" urgent>
          <p>{error}</p>
        </Alert>
      )}
      {notice && (
        <Alert title="Paper structure updated" tone="success">
          <p>{notice}</p>
        </Alert>
      )}

      {showLecturerConsensusCard && data && division && (
        <Card className="space-y-4 border-l-4 border-l-warning">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-brand">
                Review HOD MCQ &amp; Essay proportion division
              </h2>
              <p className="mt-1 text-sm text-muted">
                {data.paperStructure.courseCode} ·{' '}
                {data.paperStructure.academicYear} ·{' '}
                {data.paperStructure.semester} · {data.paperStructure.examType}
              </p>
            </div>
            <Badge tone="warning">Action required</Badge>
          </div>
          <p className="text-sm text-ink">
            The Head of Department ({division.setByHodName}) updated the Essay
            and MCQ proportion distribution for this paper on{' '}
            {dateFormat.format(new Date(division.setAt))}. Please review and
            confirm whether you agree or return it to the HOD with feedback.
          </p>
          <div className="rounded-control border border-border bg-slate-50 p-4">
            <SplitBar
              essayPercent={division.essayWeightPercent}
              mcqPercent={division.mcqWeightPercent}
            />
            {division.comments && (
              <p className="mt-3 border-t border-border pt-3 text-sm text-ink">
                <span className="font-semibold text-brand">HOD remarks: </span>
                {division.comments}
              </p>
            )}
          </div>
          {currentResponse && (
            <Alert
              title="Your current response"
              tone={currentResponse.agreed ? 'success' : 'warning'}
            >
              <p>
                {currentResponse.agreed ? 'Agreed' : 'Disagreed'}
                {currentResponse.comments
                  ? `: ${currentResponse.comments}`
                  : ''}
              </p>
            </Alert>
          )}
          {division.responses.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-brand">
                Examiner responses
              </h3>
              <DivisionResponsesList division={division} />
            </div>
          )}
          <Textarea
            id={`${idPrefix}-consensus-comments`}
            label="Comment (required if you disagree)"
            hint="If you disagree, explain the Essay / MCQ split you recommend so the HOD can adjust it."
            value={disagreement}
            onChange={(event) => setDisagreement(event.target.value)}
            disabled={submitting}
          />
          <div className="flex flex-wrap gap-3">
            <Button
              variant="success"
              onClick={() => void submitConsensus(true)}
              pending={submitting}
            >
              Agree with division
            </Button>
            <Button
              variant="danger"
              onClick={() => void submitConsensus(false)}
              pending={submitting}
            >
              Disagree and return to HOD
            </Button>
          </div>
          <p className="text-sm text-muted">
            Your response can be updated while consensus is open. Agreeing
            returns the claim to the HOD for final approval once all examiners
            confirm; disagreeing returns it to the HOD to adjust the weights.
          </p>
        </Card>
      )}

      {showHodProportionCard && data && (
        <Card className="space-y-5 border-l-4 border-l-action">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-brand">
                MCQ &amp; Essay proportion division (HOD)
              </h2>
              <p className="mt-1 text-sm text-muted">
                {data.paperStructure.courseCode}
                {data.paperStructure.courseTitle
                  ? ` — ${data.paperStructure.courseTitle}`
                  : ''}{' '}
                · {data.paperStructure.academicYear} ·{' '}
                {data.paperStructure.semester} · {data.paperStructure.examType}
              </p>
            </div>
            {division ? (
              <Badge
                tone={divisionBadge(division.status).tone}
                appearance="soft"
              >
                {divisionBadge(division.status).label}
              </Badge>
            ) : (
              <Badge tone="neutral" appearance="soft">
                HOD review option
              </Badge>
            )}
          </div>

          <p className="text-sm text-ink">
            Decide or adjust the percentage weight assigned to Essay and MCQ
            questions for this Paper Setting &amp; Marking claim. Sending a
            distribution routes the claim to the lecturer(s) to review and
            confirm before HOD approval.
          </p>

          <dl className="grid gap-3 rounded-control border border-border bg-slate-50 p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="text-xs text-muted">Paper format</dt>
              <dd className="mt-1 font-semibold text-brand">
                {submittedPaper?.paperType ?? data.paperStructure.paperType}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Essay questions</dt>
              <dd className="mt-1 font-semibold text-ink">
                {displayedEssayQuestions ?? '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">MCQ questions</dt>
              <dd className="mt-1 font-semibold text-ink">
                {displayedMcqQuestions ?? '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Current distribution</dt>
              <dd className="mt-1 font-semibold text-ink">
                Essay {data.paperStructure.essayWeightPercent}% · MCQ{' '}
                {data.paperStructure.mcqWeightPercent}%
              </dd>
            </div>
          </dl>

          {division && (
            <div className="space-y-3">
              {division.status === 'DISAGREED_RETURNED_TO_HOD' && (
                <Alert
                  title="Lecturer disagreed with the previous proportion split"
                  tone="warning"
                >
                  <p>
                    Review the lecturer’s feedback below, adjust the Essay and
                    MCQ percentages, and resend for confirmation.
                  </p>
                </Alert>
              )}
              {division.status === 'AWAITING_LECTURER_CONSENSUS' && (
                <Alert
                  title="Sent to lecturer for proportion review"
                  tone="info"
                >
                  <p>
                    Proposed split: Essay {division.essayWeightPercent}% · MCQ{' '}
                    {division.mcqWeightPercent}% (set by {division.setByHodName}{' '}
                    on {dateFormat.format(new Date(division.setAt))}).
                    {division.comments ? ` Remarks: ${division.comments}` : ''}
                  </p>
                </Alert>
              )}
              {division.status === 'CONSENSUS_REACHED' && (
                <Alert title="Lecturer consensus reached" tone="success">
                  <p>
                    All examiners agreed on Essay {division.essayWeightPercent}%
                    · MCQ {division.mcqWeightPercent}%. You can now proceed with
                    HOD approval or adjust the split again if needed.
                  </p>
                </Alert>
              )}
              <DivisionResponsesList division={division} />
            </div>
          )}

          {isHodAwaitingConsensus && !reviseWhileWaiting && (
            <div>
              <Button
                variant="secondary"
                onClick={() => setReviseWhileWaiting(true)}
              >
                Adjust split &amp; resend to lecturer
              </Button>
            </div>
          )}

          {showProportionEditor && (
            <div className="space-y-4 border-t border-border pt-4">
              <SplitBar
                essayPercent={parsedEssay ?? 0}
                mcqPercent={parsedMcq ?? 0}
              />

              <div className="space-y-2">
                <label
                  htmlFor={`${idPrefix}-division-slider`}
                  className="block text-sm font-semibold text-brand"
                >
                  Adjust Essay / MCQ split
                </label>
                <input
                  id={`${idPrefix}-division-slider`}
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={parsedEssay ?? 50}
                  disabled={submitting}
                  onChange={(event) => setBalancedEssay(event.target.value)}
                  className="w-full accent-action"
                />
                <div className="flex flex-wrap gap-2">
                  {PROPORTION_PRESETS.map((preset) => {
                    const active =
                      parsedEssay === preset.essay && parsedMcq === preset.mcq;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        disabled={submitting}
                        onClick={() =>
                          setWeightsOverride({
                            ...weights,
                            essay: String(preset.essay),
                            mcq: String(preset.mcq),
                          })
                        }
                        className={
                          'rounded-control border px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action ' +
                          (active
                            ? 'border-action bg-info-subtle text-info-ink'
                            : 'border-border bg-surface text-ink hover:border-action')
                        }
                      >
                        Essay {preset.essay}% / MCQ {preset.mcq}%
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  id={`${idPrefix}-division-essay`}
                  label="Essay weight (%)"
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  value={weights.essay}
                  disabled={submitting}
                  onChange={(event) => setBalancedEssay(event.target.value)}
                />
                <Input
                  id={`${idPrefix}-division-mcq`}
                  label="MCQ weight (%)"
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  value={weights.mcq}
                  disabled={submitting}
                  onChange={(event) => setBalancedMcq(event.target.value)}
                />
              </div>

              <p
                className={
                  'text-sm font-semibold ' +
                  (weightSumValid ? 'text-success' : 'text-danger')
                }
              >
                {weightSumValid
                  ? `Total: 100% (Essay ${parsedEssay}% + MCQ ${parsedMcq}%)`
                  : 'Essay and MCQ weights must be whole numbers totaling 100%.'}
              </p>

              <Textarea
                id={`${idPrefix}-division-comments`}
                label="Remarks for lecturer (optional)"
                hint="Optional rationale explaining why this Essay / MCQ distribution was chosen."
                value={weights.comments}
                disabled={submitting}
                onChange={(event) =>
                  setWeightsOverride({
                    ...weights,
                    comments: event.target.value,
                  })
                }
              />

              <div className="flex flex-wrap gap-3">
                <Button
                  variant="primary"
                  onClick={() => void setDivision()}
                  pending={submitting}
                  disabled={!weightSumValid}
                >
                  {division
                    ? 'Update & send to lecturer for review'
                    : 'Send distribution to lecturer for review'}
                </Button>
                {isHodAwaitingConsensus && (
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setReviseWhileWaiting(false);
                      setWeightsOverride(null);
                    }}
                    disabled={submitting}
                  >
                    Cancel
                  </Button>
                )}
              </div>
            </div>
          )}
        </Card>
      )}

      {showStandaloneDivisionSummary && division && (
        <Card className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-brand">
              HOD MCQ &amp; Essay proportion division
            </h2>
            <Badge tone={divisionBadge(division.status).tone} appearance="soft">
              {divisionBadge(division.status).label}
            </Badge>
          </div>
          <SplitBar
            essayPercent={division.essayWeightPercent}
            mcqPercent={division.mcqWeightPercent}
          />
          <p className="text-sm text-muted">
            Set by {division.setByHodName} ·{' '}
            {dateFormat.format(new Date(division.setAt))}
            {division.comments ? ` · ${division.comments}` : ''}
          </p>
          <DivisionResponsesList division={division} />
        </Card>
      )}

      {profile?.role === 'HOD' && !departmentMatches && (
        <Alert title="HOD actions unavailable" tone="warning">
          <p>
            The authenticated HOD department could not be matched to this
            applicant’s department. Structure decisions are disabled.
          </p>
        </Alert>
      )}

      <PaperStructurePanel resource={resource} onRefresh={resource.refresh} />

      {isCurrentHod && data && (
        <Card className="space-y-5">
          <h2 className="text-xl font-bold text-brand">
            Paper structure corrections
          </h2>
          <p className="text-sm text-muted">
            Structure corrections reset active claims for this examination to
            HOD review. Review the impact before confirming.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              id={`${idPrefix}-correct-total-questions`}
              label="Total questions"
              type="number"
              min={1}
              step={1}
              value={correction.totalQuestions}
              onChange={(event) =>
                editCorrection('totalQuestions', event.target.value)
              }
            />
            <Input
              id={`${idPrefix}-correct-total-mcq`}
              label="MCQ questions"
              type="number"
              min={0}
              step={1}
              value={correction.totalMcqQuestions}
              onChange={(event) =>
                editCorrection('totalMcqQuestions', event.target.value)
              }
            />
            <Input
              id={`${idPrefix}-correct-candidates`}
              label="Candidates"
              type="number"
              min={1}
              step={1}
              value={correction.totalCandidates}
              onChange={(event) =>
                editCorrection('totalCandidates', event.target.value)
              }
            />
            <Input
              id={`${idPrefix}-correct-duration`}
              label="Paper duration (hours)"
              type="number"
              min={1}
              step={1}
              value={correction.paperDurationHours}
              onChange={(event) =>
                editCorrection('paperDurationHours', event.target.value)
              }
            />
            <Input
              id={`${idPrefix}-correct-essay-weight`}
              label="Structure essay weight (%)"
              type="number"
              min={0}
              max={100}
              step={1}
              value={correction.essayWeightPercent}
              onChange={(event) =>
                editCorrection('essayWeightPercent', event.target.value)
              }
            />
            <Input
              id={`${idPrefix}-correct-mcq-weight`}
              label="Structure MCQ weight (%)"
              type="number"
              min={0}
              max={100}
              step={1}
              value={correction.mcqWeightPercent}
              onChange={(event) =>
                editCorrection('mcqWeightPercent', event.target.value)
              }
            />
          </div>
          <Textarea
            id={`${idPrefix}-correction-reason`}
            label="Correction reason"
            required
            value={correction.reason}
            onChange={(event) => editCorrection('reason', event.target.value)}
          />
          <Button
            onClick={() => {
              setError('');
              setConfirmCorrection(true);
            }}
            disabled={submitting || !correction.reason.trim()}
          >
            Review structure correction
          </Button>
        </Card>
      )}

      <Dialog
        open={confirmCorrection}
        onClose={() => setConfirmCorrection(false)}
        title="Confirm paper structure correction"
        description={`Correct ${courseCode}. The backend may reset active claims and approvals for this examination.`}
      >
        <div className="space-y-4">
          <p>Reason: {correction.reason}</p>
          <p>
            Submitting this correction updates the registered structure and
            resets active claims to HOD review. The server will report how many
            claims were reset.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => void saveCorrection()} pending={submitting}>
              Confirm correction
            </Button>
            <Button
              variant="secondary"
              onClick={() => setConfirmCorrection(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
          </div>
        </div>
      </Dialog>
    </section>
  );
}
