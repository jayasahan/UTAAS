import { record, text } from '../../auth/contracts';
import { extractCourseCode, type ClaimForm, type PaperRow } from './model';

export interface PersistedDocument {
  name: string;
  url: string;
  documentType: string;
  size?: number;
  attachedToClaim?: boolean;
}

export interface PersistedClaim {
  id: string;
  trackingNumber: string;
  status: string;
  totalAmount: number;
  formData: Record<string, unknown>;
}

export interface UploadedDocument extends PersistedDocument {
  mimetype: string;
}

const documentCategories = [
  'APPOINTMENT_LETTER',
  'EXAM_TIMETABLE',
  'ATTENDANCE_MARKS_SHEET',
] as const;

function decodeDocumentReference(value: unknown): PersistedDocument {
  const data = record(value);
  const url = text(data.url);
  const filename = url.slice('/api/v1/requests/documents/'.length);
  if (
    !url.startsWith('/api/v1/requests/documents/') ||
    !filename ||
    filename.includes('/') ||
    filename.includes('..') ||
    filename.includes('?') ||
    filename.includes('#')
  )
    throw new Error('Invalid uploaded document reference');
  const documentType = text(data.documentType);
  if (!documentCategories.some((category) => category === documentType))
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

export function decodePersistedClaim(value: unknown): PersistedClaim {
  const data = record(value);
  const amount = Number(data.totalAmount);
  if (!Number.isFinite(amount) || amount < 0) throw new Error('Invalid amount');
  return {
    id: text(data.id),
    trackingNumber: text(data.trackingNumber),
    status: text(data.status),
    totalAmount: amount,
    formData: record(data.formData),
  };
}

export function decodeUploadedDocument(value: unknown): UploadedDocument {
  const data = record(value);
  const reference = decodeDocumentReference(data);
  const size = data.size;
  if (typeof size !== 'number' || !Number.isSafeInteger(size) || size < 1)
    throw new Error('Invalid uploaded document size');
  const mimetype = text(data.mimetype);
  if (!['application/pdf', 'image/png', 'image/jpeg'].includes(mimetype))
    throw new Error('Invalid uploaded document type');
  return {
    ...reference,
    mimetype,
  };
}

export function decodeSubmittedClaim(value: unknown): PersistedClaim {
  const claim = decodePersistedClaim(value);
  if (claim.status !== 'UNDER_REVIEW')
    throw new Error('The server did not confirm claim submission.');
  return claim;
}

function numberValue(value: string, label: string): number {
  const result = Number(value);
  if (!Number.isFinite(result) || result < 0)
    throw new Error(`${label} must be a non-negative number.`);
  return result;
}

/** Maps editable UI state to the verified Nest DTO without aggregating paper rows. */
export function toDraftPayload(
  form: ClaimForm,
  supportingDocuments: PersistedDocument[] = [],
) {
  if (form.documents.length)
    throw new Error(
      'Remove locally selected files before saving. They have not been uploaded and cannot be included in this draft.',
    );
  const papers = form.papers
    .filter((paper) => paper.title.trim())
    .map((paper) => {
      const semester = paper.semester.trim();
      const examType = paper.examType.trim();
      const courseCode =
        paper.courseCode.trim() || extractCourseCode(paper.title);
      const courseTitle = paper.courseTitle.trim();
      return {
        id: paper.id,
        ...(semester ? { semester } : {}),
        ...(courseCode ? { courseCode } : {}),
        ...(courseTitle ? { courseTitle } : {}),
        title: paper.title.trim(),
        ...(examType ? { examType } : {}),
        paperType: paper.paperType,
        ...(paper.essayQuestionCount.trim() !== ''
          ? {
              essayQuestionCount: numberValue(
                paper.essayQuestionCount,
                'Essay questions',
              ),
            }
          : {}),
        ...(paper.mcqQuestionCount.trim() !== ''
          ? {
              mcqQuestionCount: numberValue(
                paper.mcqQuestionCount,
                'MCQ questions',
              ),
            }
          : {}),
        ...(paper.paperType === 'COMBINED' || paper.paperType === 'MCQ'
          ? {
              combinedPaperConfig: {
                isCombinedPaper: paper.paperType === 'COMBINED',
                ...(paper.mcqQuestionCount.trim() !== ''
                  ? {
                      mcqQuestionCount: numberValue(
                        paper.mcqQuestionCount,
                        'MCQ questions',
                      ),
                    }
                  : {}),
                ...(paper.essayQuestionCount.trim() !== ''
                  ? {
                      essayQuestionCount: numberValue(
                        paper.essayQuestionCount,
                        'Essay questions',
                      ),
                    }
                  : {}),
              },
            }
          : {}),
        durationHours: numberValue(paper.durationHours || '0', 'Duration'),
        settingCount: numberValue(paper.settingCount, 'Papers set'),
        moderationCount: numberValue(paper.moderationCount, 'Papers moderated'),
        translationCount: numberValue(
          paper.translationCount,
          'Papers translated',
        ),
        scriptCount: numberValue(paper.scriptCount, 'Scripts marked'),
        secondMarkingCount: numberValue(
          paper.secondMarkingCount,
          'Scripts second-marked',
        ),
        assessmentUnit: paper.assessmentUnit,
        assessmentQuantity: numberValue(
          paper.assessmentQuantity || '0',
          'Assessment quantity',
        ),
        ...(paper.settingShare?.isShared
          ? {
              settingShare: {
                isShared: true,
                totalQuestions: paper.settingShare.totalQuestions,
                questionsClaimed: numberValue(
                  paper.settingShare.questionsClaimed,
                  'Setting questions claimed',
                ),
                ...(paper.settingShare.essayQuestionsClaimed !== undefined &&
                paper.settingShare.essayQuestionsClaimed.trim() !== ''
                  ? {
                      essayQuestionsClaimed: numberValue(
                        paper.settingShare.essayQuestionsClaimed,
                        'Essay questions claimed',
                      ),
                    }
                  : {}),
                ...(paper.settingShare.mcqQuestionsClaimed !== undefined &&
                paper.settingShare.mcqQuestionsClaimed.trim() !== ''
                  ? {
                      mcqQuestionsClaimed: numberValue(
                        paper.settingShare.mcqQuestionsClaimed,
                        'MCQ questions claimed',
                      ),
                    }
                  : {}),
                proportion:
                  paper.settingShare.totalQuestions > 0
                    ? Number(paper.settingShare.questionsClaimed) /
                      paper.settingShare.totalQuestions
                    : 0,
              },
            }
          : {}),
        ...(paper.markingShare?.isShared
          ? {
              markingShare: {
                isShared: true,
                totalQuestions: paper.markingShare.totalQuestions,
                questionsClaimed: numberValue(
                  paper.markingShare.questionsClaimed,
                  'Marking questions claimed',
                ),
                ...(paper.markingShare.essayQuestionsClaimed !== undefined &&
                paper.markingShare.essayQuestionsClaimed.trim() !== ''
                  ? {
                      essayQuestionsClaimed: numberValue(
                        paper.markingShare.essayQuestionsClaimed,
                        'Essay questions marked',
                      ),
                    }
                  : {}),
                ...(paper.markingShare.mcqQuestionsClaimed !== undefined &&
                paper.markingShare.mcqQuestionsClaimed.trim() !== ''
                  ? {
                      mcqQuestionsClaimed: numberValue(
                        paper.markingShare.mcqQuestionsClaimed,
                        'MCQ questions marked',
                      ),
                    }
                  : {}),
                proportion:
                  paper.markingShare.totalQuestions > 0
                    ? Number(paper.markingShare.questionsClaimed) /
                      paper.markingShare.totalQuestions
                    : 0,
              },
            }
          : {}),
      };
    });
  const partialRows = form.papers.some(
    (paper) =>
      !paper.title.trim() &&
      (paper.durationHours ||
        Number(paper.settingCount) ||
        Number(paper.moderationCount) ||
        Number(paper.translationCount) ||
        Number(paper.scriptCount) ||
        Number(paper.secondMarkingCount) ||
        Number(paper.assessmentQuantity)),
  );
  if (partialRows)
    throw new Error(
      'Complete the title of each started paper row, or remove that row, before saving.',
    );
  const firstSemesterPaper = papers.find((paper) => paper.semester);
  const derivedSemester =
    firstSemesterPaper?.semester || form.academic.semester.trim();
  const firstExamTypePaper = papers.find((paper) => paper.examType);
  const derivedExamType =
    firstExamTypePaper?.examType || form.academic.examType.trim();
  const firstCoursePaper = papers.find((paper) => paper.courseCode);
  const derivedCourseCode =
    firstCoursePaper?.courseCode || form.academic.courseCode.trim();
  const derivedCourseTitle =
    firstCoursePaper?.courseTitle ||
    (firstCoursePaper && !form.academic.courseTitle.trim()
      ? firstCoursePaper.title
      : form.academic.courseTitle.trim());
  return {
    personal: { ...form.personal },
    metadata: {
      ...form.academic,
      semester: derivedSemester,
      examType: derivedExamType,
      courseCode: derivedCourseCode,
      courseTitle: derivedCourseTitle,
    },
    papers,
    supportingDocuments: supportingDocuments.map((document) => ({
      name: document.name,
      url: document.url,
      documentType: document.documentType,
      ...(document.size === undefined ? {} : { size: document.size }),
    })),
    declaration: form.declaration,
    selectedDocumentCategory: form.selectedDocumentCategory,
  };
}

/** Maps claim state to the submit DTO; no aggregate items or UI-only category are sent. */
export function toSubmissionPayload(
  form: ClaimForm,
  supportingDocuments: PersistedDocument[],
) {
  if (!form.declaration)
    throw new Error('Accept the declaration before submitting.');
  const draft = toDraftPayload(form, supportingDocuments);
  return {
    personal: draft.personal,
    metadata: draft.metadata,
    papers: draft.papers,
    supportingDocuments: draft.supportingDocuments,
    declaration: draft.declaration,
  };
}

function stringOrEmpty(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number'
    ? String(value)
    : '';
}
function decodePaper(
  value: unknown,
  index: number,
  fallbackCourseCode = '',
  fallbackCourseTitle = '',
  fallbackSemester = '',
  fallbackExamType = '',
): PaperRow {
  const item = record(value);
  const unit = item.assessmentUnit === 'hours' ? 'hours' : 'candidates';
  const decodeShare = (value: unknown) => {
    if (value == null) return undefined;
    const share = record(value);
    if (share.isShared !== true) return undefined;
    const totalQuestions = Number(share.totalQuestions);
    const questionsClaimed = Number(share.questionsClaimed);
    if (
      !Number.isSafeInteger(totalQuestions) ||
      totalQuestions < 1 ||
      !Number.isSafeInteger(questionsClaimed) ||
      questionsClaimed < 0
    )
      throw new Error('Invalid saved examiner allocation.');
    const essayClaimed =
      share.essayQuestionsClaimed !== undefined &&
      share.essayQuestionsClaimed !== null
        ? Number(share.essayQuestionsClaimed)
        : undefined;
    const mcqClaimed =
      share.mcqQuestionsClaimed !== undefined &&
      share.mcqQuestionsClaimed !== null
        ? Number(share.mcqQuestionsClaimed)
        : undefined;
    return {
      isShared: true,
      totalQuestions,
      questionsClaimed: String(questionsClaimed),
      ...(essayClaimed !== undefined &&
      Number.isSafeInteger(essayClaimed) &&
      essayClaimed >= 0
        ? { essayQuestionsClaimed: String(essayClaimed) }
        : {}),
      ...(mcqClaimed !== undefined &&
      Number.isSafeInteger(mcqClaimed) &&
      mcqClaimed >= 0
        ? { mcqQuestionsClaimed: String(mcqClaimed) }
        : {}),
    };
  };
  const semester = stringOrEmpty(item.semester) || fallbackSemester;
  const examType = stringOrEmpty(item.examType) || fallbackExamType;
  const title = stringOrEmpty(item.title);
  const courseCode =
    stringOrEmpty(item.courseCode) ||
    extractCourseCode(title) ||
    fallbackCourseCode;
  const courseTitle =
    stringOrEmpty(item.courseTitle) ||
    (courseCode && courseCode === fallbackCourseCode
      ? fallbackCourseTitle
      : '');
  const rawPaperType = item.paperType;
  const paperType =
    rawPaperType === 'MCQ' ||
    rawPaperType === 'COMBINED' ||
    rawPaperType === 'ESSAY'
      ? rawPaperType
      : 'ESSAY';
  return {
    id: stringOrEmpty(item.id) || `paper-${index + 1}`,
    semester,
    courseCode,
    courseTitle,
    title,
    examType,
    paperType,
    essayQuestionCount: stringOrEmpty(item.essayQuestionCount ?? ''),
    mcqQuestionCount: stringOrEmpty(item.mcqQuestionCount ?? ''),
    durationHours: stringOrEmpty(item.durationHours),
    settingCount: stringOrEmpty(item.settingCount ?? 0),
    moderationCount: stringOrEmpty(item.moderationCount ?? 0),
    translationCount: stringOrEmpty(item.translationCount ?? 0),
    scriptCount: stringOrEmpty(item.scriptCount ?? 0),
    secondMarkingCount: stringOrEmpty(item.secondMarkingCount ?? 0),
    assessmentUnit: unit,
    assessmentQuantity: stringOrEmpty(item.assessmentQuantity ?? 0),
    ...(decodeShare(item.settingShare)
      ? { settingShare: decodeShare(item.settingShare)! }
      : {}),
    ...(decodeShare(item.markingShare)
      ? { markingShare: decodeShare(item.markingShare)! }
      : {}),
  };
}

export function restoreFormData(
  value: Record<string, unknown>,
): Omit<ClaimForm, 'documents'> & { persistedDocuments: PersistedDocument[] } {
  const personal = value.personal == null ? {} : record(value.personal);
  const academicValue = value.metadata ?? value.academic ?? {};
  const academic = record(academicValue);
  const metaSemester = stringOrEmpty(academic.semester);
  const metaExamType = stringOrEmpty(academic.examType);
  const metaCourseCode = stringOrEmpty(academic.courseCode);
  const metaCourseTitle = stringOrEmpty(academic.courseTitle);
  const rows = Array.isArray(value.papers)
    ? value.papers.map((entry, index) =>
        decodePaper(
          entry,
          index,
          metaCourseCode,
          metaCourseTitle,
          metaSemester,
          metaExamType,
        ),
      )
    : [];
  const documents = Array.isArray(value.supportingDocuments)
    ? value.supportingDocuments.map((entry) => ({
        ...decodeDocumentReference(entry),
        attachedToClaim: true,
      }))
    : [];
  const category = value.selectedDocumentCategory;
  return {
    personal: {
      fullName: stringOrEmpty(personal.fullName),
      designation: stringOrEmpty(personal.designation),
      department: stringOrEmpty(personal.department),
      staffId: stringOrEmpty(personal.staffId),
      referenceTitle: stringOrEmpty(personal.referenceTitle),
    },
    academic: {
      academicYear: stringOrEmpty(academic.academicYear),
      semester: metaSemester,
      degreeProgramme: stringOrEmpty(academic.degreeProgramme),
      courseCode: metaCourseCode,
      courseTitle: metaCourseTitle,
      examType: stringOrEmpty(academic.examType),
      examinerRole: stringOrEmpty(academic.examinerRole),
    },
    papers: rows.length
      ? rows
      : [
          {
            id: 'paper-1',
            semester: metaSemester,
            courseCode: metaCourseCode,
            courseTitle: metaCourseTitle,
            title: '',
            examType: metaExamType,
            paperType: 'ESSAY',
            essayQuestionCount: '',
            mcqQuestionCount: '',
            durationHours: '',
            settingCount: '0',
            moderationCount: '0',
            translationCount: '0',
            scriptCount: '0',
            secondMarkingCount: '0',
            assessmentUnit: 'candidates',
            assessmentQuantity: '0',
          },
        ],
    persistedDocuments: documents,
    selectedDocumentCategory:
      category === 'EXAM_TIMETABLE' || category === 'ATTENDANCE_MARKS_SHEET'
        ? category
        : 'APPOINTMENT_LETTER',
    declaration: value.declaration === true,
  };
}
