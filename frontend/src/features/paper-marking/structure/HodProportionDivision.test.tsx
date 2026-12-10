import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StaffProfile } from '../../../auth/contracts';
import { SessionContext } from '../../../auth/session';
import type { ApiClient } from '../../../services/apiClient';
import { paperStructureFixture } from '../../../test/paperStructureFixture';
import { RequestDetailPage } from '../../../pages/RequestDetailPage';
import { OfficerPortalLayout } from '../../officer-queue/OfficerPortalLayout';
import { OfficerClaimReviewPage } from '../../officer-review/OfficerClaimReviewPage';
import { syntheticOfficerReview } from '../../officer-review/developmentFixture';

const requestId = syntheticOfficerReview.id;
const detailPath = `/requests/paper-marking/${requestId}`;
const trackingPath = `/requests/${requestId}/tracking`;
const historyPath = `/requests/${requestId}/history`;
const paperStructurePath = '/requests/paper-marking/paper-structure';
const hodDivisionPath = '/requests/paper-marking/hod-proportion-division';
const consensusPath = '/requests/paper-marking/proportion-consensus';

const hodProfile: StaffProfile = {
  id: 'hod-1',
  email: 'hod.com@example.test',
  fullName: 'Dr. Head of Department',
  role: 'HOD',
  departmentCode: 'COM',
  departmentId: 'dept-com',
};

const deanProfile: StaffProfile = {
  id: 'dean-1',
  email: 'dean@example.test',
  fullName: 'Prof. Dean',
  role: 'DEAN',
  departmentCode: 'FAC',
  departmentId: 'dept-fac',
};

const lecturerProfile: StaffProfile = {
  id: 'lecturer-1',
  email: 'lecturer@example.test',
  fullName: 'Dr. Lecturer',
  role: 'LECTURER',
  departmentCode: 'COM',
  departmentId: 'dept-com',
};

function createPaperMarkingPayloads(options?: {
  currentStageKey?: string;
  totalMcqQuestions?: number;
  essayWeightPercent?: string;
  mcqWeightPercent?: string;
  hodProportionDivision?: Record<string, unknown> | null;
}) {
  const stageKey = options?.currentStageKey ?? 'HEAD_OF_DEPARTMENT';
  const fixture = paperStructureFixture();
  fixture.paperStructure.courseCode = 'EC5060';
  fixture.paperStructure.academicYear = '2026';
  fixture.paperStructure.semester = 'Semester 1';
  fixture.paperStructure.examType = 'End Semester Examination';
  fixture.paperStructure.totalMcqQuestions = options?.totalMcqQuestions ?? 0;
  fixture.paperStructure.essayWeightPercent =
    options?.essayWeightPercent ?? '100.00';
  fixture.paperStructure.mcqWeightPercent = options?.mcqWeightPercent ?? '0.00';

  const structurePayload = {
    ...fixture,
    paperStructure: {
      ...fixture.paperStructure,
      ...(options?.hodProportionDivision
        ? { hodProportionDivision: options.hodProportionDivision }
        : {}),
    },
  };

  return {
    detail: {
      id: requestId,
      trackingNumber: syntheticOfficerReview.trackingNumber,
      status: 'UNDER_REVIEW',
      currentStageKey: stageKey,
      totalAmount: 18750,
      createdAt: syntheticOfficerReview.submittedAt,
      applicant: {
        fullName: 'Dr. Lecturer',
        department: { name: 'Computer Engineering', code: 'COM' },
      },
      formData: {
        personal: syntheticOfficerReview.personal,
        metadata: {
          ...syntheticOfficerReview.academic,
          academicYear: '2026',
          semester: 'Semester 1',
          courseCode: 'EC5060',
          courseTitle: 'Software Engineering',
          examType: 'End Semester Examination',
        },
        papers: [
          {
            semester: 'Semester 1',
            courseCode: 'EC5060',
            title: 'EC5060 — Software Engineering',
            paperType: 'COMBINED',
            essayQuestionCount: 4,
            mcqQuestionCount: 20,
            durationHours: 3,
            settingCount: 1,
            moderationCount: 0,
            translationCount: 0,
            scriptCount: 80,
            secondMarkingCount: 0,
            assessmentUnit: 'candidates',
            assessmentQuantity: 0,
          },
        ],
        feeCalculation: { items: syntheticOfficerReview.feeLines },
        supportingDocuments: [],
      },
    },
    tracking: {
      ...syntheticOfficerReview.tracking,
      requestTypeCode: 'PAPER_MARKING',
      currentStage:
        stageKey === 'LECTURER_PROPORTION_CONSENSUS'
          ? {
              key: 'LECTURER_PROPORTION_CONSENSUS',
              name: 'Submitted',
              order: 0,
              assignedRole: 'LECTURER',
            }
          : {
              key: 'HEAD_OF_DEPARTMENT',
              name: 'Head of Department review',
              order: 1,
              assignedRole: 'HOD',
            },
    },
    history: syntheticOfficerReview.history,
    structure: structurePayload,
  };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('HOD MCQ & Essay proportion division and lecturer consensus flow', () => {
  it('lets HOD adjust Essay/MCQ distribution on Paper Setting & Marking even when registered MCQ count is 0 and sends it to the lecturer', async () => {
    const user = userEvent.setup();
    const state = createPaperMarkingPayloads({ totalMcqQuestions: 0 });

    const get = vi.fn(
      async (path: string, decode: (value: unknown) => unknown) => {
        if (path === '/auth/me') return decode(hodProfile);
        if (path === detailPath) return decode(state.detail);
        if (path === trackingPath) return decode(state.tracking);
        if (path === historyPath) return decode(state.history);
        if (path === paperStructurePath) return decode(state.structure);
        throw new Error(`Unexpected GET ${path}`);
      },
    );
    const post = vi.fn(
      async (
        path: string,
        body: Record<string, unknown>,
        decode: (value: unknown) => unknown,
      ) => {
        if (path !== hodDivisionPath)
          throw new Error(`Unexpected POST ${path}`);
        const division = {
          essayWeightPercent: Number(body.essayWeightPercent),
          mcqWeightPercent: Number(body.mcqWeightPercent),
          comments: String(body.comments ?? ''),
          setByHodId: hodProfile.id,
          setByHodName: hodProfile.fullName,
          setAt: '2026-10-22T09:00:00.000Z',
          status: 'AWAITING_LECTURER_CONSENSUS',
          responses: [],
        };
        state.detail.currentStageKey = 'LECTURER_PROPORTION_CONSENSUS';
        state.tracking.currentStage = {
          key: 'LECTURER_PROPORTION_CONSENSUS',
          name: 'Submitted',
          order: 0,
          assignedRole: 'LECTURER',
        };
        state.structure = {
          ...state.structure,
          paperStructure: {
            ...state.structure.paperStructure,
            paperType: 'COMBINED',
            essayWeightPercent: `${body.essayWeightPercent}.00`,
            mcqWeightPercent: `${body.mcqWeightPercent}.00`,
            hodProportionDivision: division,
          },
        };
        return decode({
          ...state.structure.paperStructure,
        });
      },
    );

    const client = {
      get,
      post,
      downloadDocument: vi.fn(),
    } as unknown as ApiClient;

    render(
      <SessionContext.Provider
        value={{ status: 'authenticated', message: '', client, version: 1 }}
      >
        <MemoryRouter initialEntries={[`/officer/queue/${requestId}`]}>
          <Routes>
            <Route element={<OfficerPortalLayout />}>
              <Route
                path="/officer/queue/:requestId"
                element={<OfficerClaimReviewPage />}
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </SessionContext.Provider>,
    );

    expect(
      await screen.findByRole('heading', {
        name: /MCQ & Essay proportion division \(HOD\)/,
      }),
    ).toBeVisible();

    // Auto-balances MCQ when Essay preset is selected
    await user.click(
      screen.getByRole('button', { name: 'Essay 60% / MCQ 40%' }),
    );
    expect(screen.getByLabelText(/^Essay weight \(%\)/)).toHaveValue(60);
    expect(screen.getByLabelText(/^MCQ weight \(%\)/)).toHaveValue(40);

    // Changing MCQ input auto-balances Essay input
    fireEvent.change(screen.getByLabelText(/^MCQ weight \(%\)/), {
      target: { value: '35' },
    });
    expect(screen.getByLabelText(/^Essay weight \(%\)/)).toHaveValue(65);
    expect(screen.getByLabelText(/^MCQ weight \(%\)/)).toHaveValue(35);

    await user.type(
      screen.getByLabelText(/Remarks for lecturer/i),
      'Adjusted based on MCQ question weighting.',
    );

    const submitButton = screen.getByRole('button', {
      name: 'Send distribution to lecturer for review',
    });
    expect(submitButton).toBeEnabled();
    await user.click(submitButton);

    await waitFor(() =>
      expect(post).toHaveBeenCalledWith(
        hodDivisionPath,
        {
          courseCode: 'EC5060',
          academicYear: '2026',
          semester: 'Semester 1',
          examType: 'End Semester Examination',
          essayWeightPercent: 65,
          mcqWeightPercent: 35,
          comments: 'Adjusted based on MCQ question weighting.',
        },
        expect.any(Function),
      ),
    );

    expect(
      await screen.findByText('Sent to lecturer for proportion review'),
    ).toBeVisible();
    expect(
      screen.getByText('Awaiting lecturer proportion review'),
    ).toBeVisible();
    expect(
      screen.getByText(/Awaiting Lecturer Proportion Consensus/),
    ).toBeVisible();
  });

  it('does NOT show MCQ & Essay proportion division for General Reimbursement or Examination Duty claims', async () => {
    for (const kind of ['general-reimbursement', 'examination-duty'] as const) {
      cleanup();
      const isReimbursement = kind === 'general-reimbursement';
      const get = vi.fn(
        async (path: string, decode: (value: unknown) => unknown) => {
          if (path === '/auth/me') return decode(hodProfile);
          if (path === detailPath)
            return decode({
              id: requestId,
              trackingNumber: syntheticOfficerReview.trackingNumber,
              status: 'UNDER_REVIEW',
              currentStageKey: 'HEAD_OF_DEPARTMENT',
              totalAmount: 2500,
              createdAt: syntheticOfficerReview.submittedAt,
              applicant: {
                fullName: 'Dr. Lecturer',
                department: { name: 'Computer Engineering', code: 'COM' },
              },
              formData: isReimbursement
                ? {
                    personal: syntheticOfficerReview.personal,
                    expenses: [
                      {
                        date: '2026-11-10',
                        description: 'Lab cables',
                        category: 'Equipment',
                        receiptNumber: 'R-01',
                        amount: 2500,
                      },
                    ],
                  }
                : {
                    personal: syntheticOfficerReview.personal,
                    duties: [
                      {
                        date: '2026-11-10',
                        duty: 'Hall supervision',
                        startTime: '09:00',
                        endTime: '12:00',
                        dutyType: 'Invigilator',
                        remarks: '',
                        amount: 2500,
                      },
                    ],
                  },
            });
          if (path === trackingPath)
            return decode({
              ...syntheticOfficerReview.tracking,
              requestType: isReimbursement
                ? 'General Reimbursement Claim'
                : 'Examination Duty Reimbursement Claim',
              requestTypeCode: isReimbursement
                ? 'GENERAL_REIMBURSEMENT'
                : 'EXAMINATION_DUTY',
            });
          if (path === historyPath)
            return decode(syntheticOfficerReview.history);
          throw new Error(`Unexpected GET ${path}`);
        },
      );

      const client = {
        get,
        post: vi.fn(),
        downloadDocument: vi.fn(),
      } as unknown as ApiClient;

      render(
        <SessionContext.Provider
          value={{ status: 'authenticated', message: '', client, version: 1 }}
        >
          <MemoryRouter initialEntries={[`/officer/queue/${requestId}`]}>
            <Routes>
              <Route element={<OfficerPortalLayout />}>
                <Route
                  path="/officer/queue/:requestId"
                  element={<OfficerClaimReviewPage />}
                />
              </Route>
            </Routes>
          </MemoryRouter>
        </SessionContext.Provider>,
      );

      expect(
        await screen.findByRole('heading', {
          name: isReimbursement
            ? 'Expense Particulars'
            : 'Examination Duty Particulars',
        }),
      ).toBeVisible();
      expect(
        screen.queryByRole('heading', {
          name: /MCQ & Essay proportion division/,
        }),
      ).not.toBeInTheDocument();
      expect(get.mock.calls.some(([path]) => path === paperStructurePath)).toBe(
        false,
      );
    }
  });

  it('does NOT show HOD MCQ & Essay proportion division to non-HOD reviewers like Dean', async () => {
    const state = createPaperMarkingPayloads();
    const get = vi.fn(
      async (path: string, decode: (value: unknown) => unknown) => {
        if (path === '/auth/me') return decode(deanProfile);
        if (path === detailPath) return decode(state.detail);
        if (path === trackingPath) return decode(state.tracking);
        if (path === historyPath) return decode(state.history);
        throw new Error(`Unexpected GET ${path}`);
      },
    );
    const client = {
      get,
      post: vi.fn(),
      downloadDocument: vi.fn(),
    } as unknown as ApiClient;

    render(
      <SessionContext.Provider
        value={{ status: 'authenticated', message: '', client, version: 1 }}
      >
        <MemoryRouter initialEntries={[`/officer/queue/${requestId}`]}>
          <Routes>
            <Route element={<OfficerPortalLayout />}>
              <Route
                path="/officer/queue/:requestId"
                element={<OfficerClaimReviewPage />}
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </SessionContext.Provider>,
    );

    expect(
      await screen.findByRole('heading', {
        name: 'Paper Setting & Marking Details',
      }),
    ).toBeVisible();
    expect(
      screen.queryByRole('heading', {
        name: /MCQ & Essay proportion division/,
      }),
    ).not.toBeInTheDocument();
    expect(get.mock.calls.some(([path]) => path === paperStructurePath)).toBe(
      false,
    );
  });

  it('lets the lecturer review HOD proportion division and disagree (requiring comment) or agree', async () => {
    const user = userEvent.setup();
    const state = createPaperMarkingPayloads({
      currentStageKey: 'LECTURER_PROPORTION_CONSENSUS',
      totalMcqQuestions: 20,
      essayWeightPercent: '60.00',
      mcqWeightPercent: '40.00',
      hodProportionDivision: {
        essayWeightPercent: '60.00',
        mcqWeightPercent: '40.00',
        comments: 'Balanced 60/40 split for 4 essay and 20 MCQ questions.',
        setByHodId: hodProfile.id,
        setByHodName: hodProfile.fullName,
        setAt: '2026-10-22T09:00:00.000Z',
        status: 'AWAITING_LECTURER_CONSENSUS',
        responses: [],
      },
    });

    const get = vi.fn(
      async (path: string, decode: (value: unknown) => unknown) => {
        if (path === '/auth/me') return decode(lecturerProfile);
        if (path === detailPath) return decode(state.detail);
        if (path === trackingPath) return decode(state.tracking);
        if (path === historyPath) return decode(state.history);
        if (path === paperStructurePath) return decode(state.structure);
        throw new Error(`Unexpected GET ${path}`);
      },
    );
    const post = vi.fn(
      async (
        path: string,
        body: Record<string, unknown>,
        decode: (value: unknown) => unknown,
      ) => {
        if (path !== consensusPath) throw new Error(`Unexpected POST ${path}`);
        const agreed = Boolean(body.agreed);
        state.detail.currentStageKey = 'HEAD_OF_DEPARTMENT';
        state.tracking.currentStage = {
          key: 'HEAD_OF_DEPARTMENT',
          name: 'Head of Department review',
          order: 1,
          assignedRole: 'HOD',
        };
        const status = agreed
          ? 'CONSENSUS_REACHED'
          : 'DISAGREED_RETURNED_TO_HOD';
        state.structure = {
          ...state.structure,
          paperStructure: {
            ...state.structure.paperStructure,
            hodProportionDivision: {
              ...((state.structure.paperStructure as Record<string, unknown>)
                .hodProportionDivision as Record<string, unknown>),
              status,
              responses: [
                {
                  lecturerId: lecturerProfile.id,
                  lecturerName: lecturerProfile.fullName,
                  agreed,
                  comments: String(body.comments ?? ''),
                  respondedAt: '2026-10-22T10:00:00.000Z',
                },
              ],
            },
          },
        };
        return decode({
          status,
          message: agreed
            ? 'All examiners have agreed on the proportion division.'
            : 'Disagreement recorded and returned to HOD.',
          paperStructure: state.structure.paperStructure,
        });
      },
    );

    const client = {
      get,
      post,
      downloadDocument: vi.fn(),
    } as unknown as ApiClient;

    render(
      <SessionContext.Provider
        value={{ status: 'authenticated', message: '', client, version: 1 }}
      >
        <MemoryRouter initialEntries={[`/requests/${requestId}`]}>
          <Routes>
            <Route
              path="/requests/:requestId"
              element={<RequestDetailPage />}
            />
          </Routes>
        </MemoryRouter>
      </SessionContext.Provider>,
    );

    expect(
      await screen.findByRole('heading', {
        name: /Review HOD MCQ & Essay proportion division/,
      }),
    ).toBeVisible();
    expect(
      screen.getByText(
        /Balanced 60\/40 split for 4 essay and 20 MCQ questions/,
      ),
    ).toBeVisible();

    // Disagree without comment fails validation locally
    await user.click(
      screen.getByRole('button', { name: 'Disagree and return to HOD' }),
    );
    expect(
      screen.getByText('Add a comment explaining why you disagree.'),
    ).toBeVisible();
    expect(post).not.toHaveBeenCalled();

    // Agree posts consensus payload
    await user.click(
      screen.getByRole('button', { name: 'Agree with division' }),
    );
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith(
        consensusPath,
        {
          courseCode: 'EC5060',
          academicYear: '2026',
          semester: 'Semester 1',
          examType: 'End Semester Examination',
          agreed: true,
        },
        expect.any(Function),
      ),
    );
    expect(
      await screen.findByText(
        'All examiners have agreed on the proportion division.',
      ),
    ).toBeVisible();
  });
});
