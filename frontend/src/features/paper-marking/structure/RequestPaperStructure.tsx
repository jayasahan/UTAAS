import { decodeProfile } from '../../../auth/contracts';
import type { StaffProfile } from '../../../auth/contracts';
import { useSession } from '../../../auth/session';
import type { RequestStatus } from '../../requests/contracts';
import { useRequestResource } from '../../requests/useRequestResource';
import { extractCourseCode } from '../model';
import { PaperStructureWorkflow } from './PaperStructureWorkflow';

interface ClaimStructureTarget {
  key: string;
  courseCode: string;
  semester: string;
  examType: string;
}

function extractClaimStructureTargets(
  formData: Record<string, unknown>,
): ClaimStructureTarget[] {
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
  const defaultSemester =
    meta && typeof meta.semester === 'string' ? meta.semester.trim() : '';
  const defaultExamType =
    meta && typeof meta.examType === 'string' ? meta.examType.trim() : '';
  const targets: ClaimStructureTarget[] = [];
  const seen = new Set<string>();
  const add = (courseCode: unknown, semester: unknown, examType: unknown) => {
    if (typeof courseCode !== 'string') return;
    const normalized = courseCode.trim().toUpperCase();
    const sem =
      typeof semester === 'string' && semester.trim()
        ? semester.trim()
        : defaultSemester;
    const type =
      typeof examType === 'string' && examType.trim()
        ? examType.trim()
        : defaultExamType;
    if (!normalized) return;
    const key = [normalized, sem, type].filter(Boolean).join('::');
    if (seen.has(key)) return;
    seen.add(key);
    targets.push({
      key,
      courseCode: normalized,
      semester: sem,
      examType: type,
    });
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
      add(direct || extracted, row.semester, row.examType);
    }
  }
  if (targets.length === 0 && meta)
    add(meta.courseCode, meta.semester, meta.examType);
  return targets;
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
  onUpdated: (notice?: string) => void;
}) {
  const session = useSession();
  const profile = useRequestResource(
    viewerProfile ? null : session.client ? '/auth/me' : null,
    decodeProfile,
  );
  const targets = extractClaimStructureTargets(formData);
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
  if (targets.length === 0) {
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
  if (targets.length === 1) {
    const only = targets[0]!;
    return (
      <PaperStructureWorkflow
        formData={{
          ...formData,
          metadata: {
            ...baseMetadata,
            courseCode: only.courseCode,
            ...(only.semester ? { semester: only.semester } : {}),
            ...(only.examType ? { examType: only.examType } : {}),
          },
        }}
        status={status}
        currentStageKey={currentStageKey}
        applicantDepartmentCode={applicantDepartmentCode}
        viewerProfile={viewerProfile ?? profile.data}
        onUpdated={onUpdated}
      />
    );
  }
  return (
    <div className="space-y-6">
      {targets.map((target) => (
        <PaperStructureWorkflow
          key={target.key}
          formData={{
            ...formData,
            metadata: {
              ...baseMetadata,
              courseCode: target.courseCode,
              ...(target.semester ? { semester: target.semester } : {}),
              ...(target.examType ? { examType: target.examType } : {}),
            },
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
