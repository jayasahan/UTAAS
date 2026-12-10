import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { decodeProfile } from '../auth/contracts';
import { Card } from '../components/common/Card';
import { Alert, EmptyState, Skeleton } from '../components/common/Feedback';
import { RequestStatusBadge } from '../components/tracking/RequestStatusBadge';
import { WorkflowStepper } from '../components/tracking/Steppers';
import {
  decodeRequestDetail,
  decodeRequestHistory,
  decodeRequestTracking,
  displayMetadata,
  personalReferenceTitle,
} from '../features/requests/contracts';
import {
  detailApiPathForKind,
  detectClaimKind,
  type ClaimKind,
} from '../features/requests/requestTypes';
import { ReimbursementClaimDetails } from '../features/requests/ReimbursementClaimDetails';
import { CorrectionReview } from '../features/corrections/CorrectionReview';
import { useRequestResource } from '../features/requests/useRequestResource';
import type { RequestResource } from '../features/requests/useRequestResource';
import { RequestPaperStructure } from '../features/paper-marking/structure/RequestPaperStructure';

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const amount = new Intl.NumberFormat('en-LK', {
  style: 'currency',
  currency: 'LKR',
});
const date = new Intl.DateTimeFormat('en-LK', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

function submissionConfirmation(value: unknown): {
  trackingNumber: string;
  totalAmount: number;
} | null {
  if (!value || typeof value !== 'object') return null;
  const data = value as Record<string, unknown>;
  if (
    typeof data.trackingNumber !== 'string' ||
    !data.trackingNumber.trim() ||
    typeof data.totalAmount !== 'number' ||
    !Number.isFinite(data.totalAmount) ||
    data.totalAmount < 0
  )
    return null;
  return { trackingNumber: data.trackingNumber, totalAmount: data.totalAmount };
}

function RequestLoadState({
  title,
  resource,
}: {
  title: string;
  resource: RequestResource<unknown>;
}) {
  if (resource.status === 'loading')
    return (
      <Card>
        <Skeleton label={`Loading ${title}`} />
      </Card>
    );
  if (resource.status === 'error' || resource.status === 'unavailable')
    return (
      <Alert
        title={`${title} ${resource.status === 'error' ? 'could not be loaded' : 'is unavailable'}`}
        tone={resource.status === 'error' ? 'danger' : 'info'}
      >
        <p>{resource.message}</p>
        {resource.status === 'error' && (
          <button
            type="button"
            onClick={resource.retry}
            className="mt-3 rounded-control border border-border px-4 py-2 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
          >
            Retry
          </button>
        )}
      </Alert>
    );
  return null;
}

export function RequestDetailPage() {
  const { requestId = '' } = useParams();
  const location = useLocation();
  const [workflowNotice, setWorkflowNotice] = useState<{
    requestId: string;
    message: string;
  } | null>(null);
  const visibleWorkflowNotice =
    workflowNotice !== null && workflowNotice.requestId === requestId
      ? workflowNotice.message
      : null;
  const routeState = location.state as {
    claimKind?: ClaimKind;
    submissionConfirmed?: unknown;
    resubmissionConfirmed?: unknown;
  } | null;
  const resubmission = submissionConfirmation(
    routeState?.resubmissionConfirmed,
  );
  const confirmation =
    submissionConfirmation(routeState?.submissionConfirmed) ?? resubmission;
  const validId = uuidPattern.test(requestId);
  const pathId = validId ? encodeURIComponent(requestId) : null;
  const detail = useRequestResource(
    validId ? detailApiPathForKind(requestId, routeState?.claimKind) : null,
    decodeRequestDetail,
  );
  const tracking = useRequestResource(
    pathId && detail.data ? `/requests/${pathId}/tracking` : null,
    decodeRequestTracking,
  );
  const history = useRequestResource(
    pathId && detail.data ? `/requests/${pathId}/history` : null,
    decodeRequestHistory,
  );
  const claimKind: ClaimKind = detail.data
    ? detectClaimKind(
        detail.data.formData,
        tracking.data?.requestTypeCode ?? tracking.data?.requestType ?? null,
      )
    : (routeState?.claimKind ?? 'paper-marking');
  const isPaperMarking = claimKind === 'paper-marking';
  const correctionProfile = useRequestResource(
    detail.data?.status === 'RETURNED_FOR_CORRECTION' ? '/auth/me' : null,
    decodeProfile,
  );
  const canEditCorrection =
    detail.data?.status === 'RETURNED_FOR_CORRECTION' &&
    detail.data.currentStageKey === 'LECTURER_CORRECTION' &&
    correctionProfile.data?.role === 'LECTURER';
  const correctionEditReason =
    detail.data?.currentStageKey !== 'LECTURER_CORRECTION'
      ? 'This request is not currently assigned to the lecturer correction stage.'
      : correctionProfile.status === 'loading'
        ? 'Checking the authenticated account before enabling editing.'
        : correctionProfile.data?.role !== 'LECTURER'
          ? 'Only the authenticated lecturer can edit this returned application.'
          : undefined;

  if (!validId)
    return (
      <section aria-labelledby="request-title" className="space-y-6">
        <h1 id="request-title" className="text-display font-bold text-brand">
          Application details
        </h1>
        <EmptyState title="Invalid request identifier">
          <Link className="underline" to="/requests">
            Return to My Requests
          </Link>
        </EmptyState>
      </section>
    );

  return (
    <section aria-labelledby="request-title" className="space-y-6">
      {confirmation && (
        <div
          role="status"
          className="rounded-control border border-success bg-teal-50 p-4 text-brand"
        >
          <h2 className="font-bold">
            {resubmission
              ? 'Corrections resubmitted successfully'
              : 'Claim submitted successfully'}
          </h2>
          <p>
            Reference {confirmation.trackingNumber} · Server-confirmed total:{' '}
            {amount.format(confirmation.totalAmount)}
          </p>
        </div>
      )}
      <Link
        to="/requests"
        className="inline-block font-semibold text-action underline"
      >
        ← My Requests
      </Link>
      {detail.data ? (
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1
              id="request-title"
              className="text-display font-bold text-brand"
            >
              Application details
            </h1>
            {personalReferenceTitle(detail.data.formData) && (
              <p className="mt-2 font-semibold text-ink">
                {personalReferenceTitle(detail.data.formData)}{' '}
                <span className="text-xs font-normal text-muted">
                  (My Reference Title — only visible to you)
                </span>
              </p>
            )}
            <p className="mt-2 text-muted">
              {detail.data.trackingNumber} · Created{' '}
              {date.format(new Date(detail.data.createdAt))}
            </p>
          </div>
          <RequestStatusBadge status={detail.data.status} />
        </header>
      ) : (
        <header>
          <h1 id="request-title" className="text-display font-bold text-brand">
            Application details
          </h1>
        </header>
      )}

      {visibleWorkflowNotice && (
        <Alert title="Paper proportion updated" tone="success">
          <p>{visibleWorkflowNotice}</p>
        </Alert>
      )}
      {!detail.data && (
        <RequestLoadState title="Request details" resource={detail} />
      )}
      {detail.data &&
        isPaperMarking &&
        detail.data.status === 'RETURNED_FOR_CORRECTION' && (
          <CorrectionReview
            request={detail.data}
            tracking={tracking.data}
            history={history.data}
            canEdit={canEditCorrection}
            {...(correctionEditReason
              ? { editReason: correctionEditReason }
              : {})}
          />
        )}
      {detail.data &&
        !isPaperMarking &&
        detail.data.status === 'RETURNED_FOR_CORRECTION' && (
          <Alert title="Returned for correction" tone="warning">
            <p>
              This claim has been returned for correction. Review the approval
              progress and history below for reviewer comments.
            </p>
            {canEditCorrection ? (
              <div className="mt-3">
                <Link
                  to={`/requests/new/${claimKind}?correctionId=${encodeURIComponent(detail.data.id)}`}
                  className="inline-flex min-h-11 items-center justify-center rounded-control bg-action px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
                >
                  Edit &amp; resubmit
                </Link>
              </div>
            ) : (
              correctionEditReason && (
                <p className="mt-2 text-sm text-muted">{correctionEditReason}</p>
              )
            )}
          </Alert>
        )}
      {detail.data && isPaperMarking && (
        <div className="flex flex-col gap-6">
          {detail.data.status !== 'RETURNED_FOR_CORRECTION' && (
            <div
              className={
                detail.data.currentStageKey === 'LECTURER_PROPORTION_CONSENSUS'
                  ? 'order-2'
                  : 'order-1'
              }
            >
              <Card>
                <h2 className="text-lg font-bold text-brand">
                  Claim information
                </h2>
                <dl className="mt-4 grid min-w-0 gap-4 sm:grid-cols-2">
                  {displayMetadata(detail.data.formData).map((field) => (
                    <div
                      key={field.label}
                      className="min-w-0 [overflow-wrap:anywhere]"
                    >
                      <dt className="text-sm text-muted">{field.label}</dt>
                      <dd className="font-semibold text-ink">{field.value}</dd>
                    </div>
                  ))}
                  <div>
                    <dt className="text-sm text-muted">Request type</dt>
                    <dd className="font-semibold text-ink">
                      {tracking.data?.requestType ?? 'Request type unavailable'}
                    </dd>
                  </div>
                </dl>
              </Card>
            </div>
          )}
          <div
            className={
              detail.data.currentStageKey === 'LECTURER_PROPORTION_CONSENSUS'
                ? 'order-1'
                : 'order-2'
            }
          >
            <RequestPaperStructure
              key={detail.data.id}
              formData={detail.data.formData}
              status={detail.data.status}
              currentStageKey={detail.data.currentStageKey}
              applicantDepartmentCode={
                detail.data.applicant?.department?.code ?? null
              }
              onUpdated={(message) => {
                if (message) setWorkflowNotice({ requestId, message });
                detail.retry();
                tracking.retry();
                history.retry();
              }}
            />
          </div>
        </div>
      )}
      {detail.data && !isPaperMarking && (
        <ReimbursementClaimDetails
          kind={claimKind}
          formData={detail.data.formData}
          requestType={tracking.data?.requestType ?? null}
        />
      )}
      <section
        aria-labelledby="tracking-title"
        className="space-y-3"
        hidden={!detail.data}
      >
        <h2 id="tracking-title" className="text-xl font-bold text-brand">
          Approval progress
        </h2>
        {!tracking.data && (
          <RequestLoadState title="Approval progress" resource={tracking} />
        )}
        {tracking.data && (
          <>
            <Card className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-semibold text-brand">
                  Current stage:{' '}
                  {tracking.data.currentStage.key ===
                  'LECTURER_PROPORTION_CONSENSUS'
                    ? 'Awaiting Lecturer Proportion Consensus'
                    : tracking.data.currentStage.name}
                </p>
                <p className="text-sm text-muted">
                  Assigned role:{' '}
                  {tracking.data.currentStage.key ===
                  'LECTURER_PROPORTION_CONSENSUS'
                    ? 'LECTURER'
                    : tracking.data.currentStage.assignedRole.replaceAll(
                        '_',
                        ' ',
                      )}
                </p>
              </div>
              <p className="font-bold text-brand">
                Server amount: {amount.format(tracking.data.totalAmount)}
              </p>
            </Card>
            <WorkflowStepper
              stages={tracking.data.stages.map((stage) => ({
                id: stage.key,
                label: stage.name,
                state:
                  stage.status === 'APPROVED'
                    ? 'completed'
                    : stage.status === 'IN_PROGRESS'
                      ? 'active'
                      : stage.status === 'RETURNED'
                        ? 'returned'
                        : 'pending',
                detail: [
                  stage.actorName,
                  stage.completedAt
                    ? date.format(new Date(stage.completedAt))
                    : null,
                  stage.comments,
                ]
                  .filter(Boolean)
                  .join(' · '),
              }))}
            />
          </>
        )}
      </section>

      <section
        aria-labelledby="history-title"
        className="space-y-3"
        hidden={!detail.data}
      >
        <h2 id="history-title" className="text-xl font-bold text-brand">
          Approval history
        </h2>
        {!history.data && (
          <RequestLoadState title="Approval history" resource={history} />
        )}
        {history.data && history.data.events.length === 0 && (
          <EmptyState title="No history is available yet">
            <p>The backend has not returned any audit events.</p>
          </EmptyState>
        )}
        {history.data && history.data.events.length > 0 && (
          <ol className="space-y-3">
            {history.data.events.map((event) => (
              <li key={event.id}>
                <Card>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold text-brand">
                        {event.actionType.replaceAll('_', ' ')}
                      </p>
                      <p className="text-sm text-muted">
                        {event.actorName} ·{' '}
                        {event.actorRole.replaceAll('_', ' ')}
                      </p>
                    </div>
                    <time
                      dateTime={event.createdAt}
                      className="text-sm text-muted"
                    >
                      {date.format(new Date(event.createdAt))}
                    </time>
                  </div>
                  <p className="mt-3 text-sm text-ink">
                    {event.previousStatus?.replaceAll('_', ' ') ??
                      'Initial state'}{' '}
                    → {event.newStatus.replaceAll('_', ' ')}
                  </p>
                  {event.comment && (
                    <p className="mt-2 text-sm">{event.comment}</p>
                  )}
                  {event.fieldDiff &&
                    Object.keys(event.fieldDiff).length > 0 && (
                      <details className="mt-3 rounded-control border border-border p-3">
                        <summary className="cursor-pointer font-semibold text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action">
                          Changed fields
                        </summary>
                        <dl className="mt-3 grid min-w-0 gap-3 sm:grid-cols-2">
                          {Object.entries(event.fieldDiff).map(
                            ([field, value]) => (
                              <div
                                key={field}
                                className="min-w-0 [overflow-wrap:anywhere]"
                              >
                                <dt className="text-sm text-muted">{field}</dt>
                                <dd className="font-medium text-ink">
                                  {typeof value === 'string'
                                    ? value
                                    : (JSON.stringify(value) ?? '—')}
                                </dd>
                              </div>
                            ),
                          )}
                        </dl>
                      </details>
                    )}
                </Card>
              </li>
            ))}
          </ol>
        )}
      </section>
    </section>
  );
}
