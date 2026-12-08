import { decodeProfile } from '../../../auth/contracts';
import type { StaffProfile } from '../../../auth/contracts';
import { useSession } from '../../../auth/session';
import type { RequestStatus } from '../../requests/contracts';
import { useRequestResource } from '../../requests/useRequestResource';
import { extractCourseCode } from '../model';
import { PaperStructureWorkflow } from './PaperStructureWorkflow';

function extractClaimCourseCodes(formData: Record<string, unknown>): string[] {
  const codes: string[] = [];
  const seen = new Set<string>();
  const add = (value: unknown) => {
    if (typeof value !== 'string') return;
    const normalized = value.trim().toUpperCase();
    if (!normalized || seen.has(normalized)) return;
    seen.add(normalized);
    codes.push(normalized);
  };
  if (Array.isArray(formData.papers)) {
    for (const entry of formData.papers) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
      const row = entry as Record<string, unknown>;
      const direct =
        typeof row.courseCode === 'string' ? row.courseCode.trim() : '';
      const extracted =
        !direct && typeof row.title === 'string'
          ? extractCourseCode(row.title)
          : '';
      add(direct || extracted);
    }
  }
  const meta =
    formData.metadata &&
    typeof formData.metadata === 'object' &&
    !Array.isArray(formData.metadata)
      ? (formData.metadata as Record<string, unknown>)
      : formData.academic &&
          typeof formData.academic === 'object' &&
          !Array.isArray(formData.academic)
        ? (formData.academic as Record<string, unknown>)
        : null;
  if (codes.length === 0 && meta) add(meta.courseCode);
  return codes;
}

/** Mounted after an authorized claim detail loads, including after submit/resubmit navigation. */
export function RequestPaperStructure({
  formData,
  status,
  currentStageKey,
  applicantDepartmentCode,
  viewerProfile,
  onUpdated,
}: {
  formData: Record<string, unknown>;
  status: RequestStatus;
  currentStageKey: string;
  applicantDepartmentCode: string | null;
  viewerProfile?: StaffProfile | null;
  onUpdated: () => void;
}) {
  const session = useSession();
  const profile = useRequestResource(
    viewerProfile ? null : session.client ? '/auth/me' : null,
    decodeProfile,
  );
  const courseCodes = extractClaimCourseCodes(formData);
  if (courseCodes.length <= 1) {
    return (
      <PaperStructureWorkflow
        formData={formData}
        status={status}
        currentStageKey={currentStageKey}
        applicantDepartmentCode={applicantDepartmentCode}
        viewerProfile={viewerProfile ?? profile.data}
        onUpdated={onUpdated}
      />
    );
  }
  const baseMetadata =
    formData.metadata &&
    typeof formData.metadata === 'object' &&
    !Array.isArray(formData.metadata)
      ? (formData.metadata as Record<string, unknown>)
      : formData.academic &&
          typeof formData.academic === 'object' &&
          !Array.isArray(formData.academic)
        ? (formData.academic as Record<string, unknown>)
        : {};
  return (
    <div className="space-y-6">
      {courseCodes.map((courseCode) => (
        <PaperStructureWorkflow
          key={courseCode}
          formData={{
            ...formData,
            metadata: { ...baseMetadata, courseCode },
          }}
          status={status}
          currentStageKey={currentStageKey}
          applicantDepartmentCode={applicantDepartmentCode}
          viewerProfile={viewerProfile ?? profile.data}
          onUpdated={onUpdated}
        />
      ))}
    </div>
  );
}
