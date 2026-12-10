import type { ReactNode } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SessionContext } from '../../auth/session';
import { ApplicationsPage } from '../../pages/ApplicationsPage';
import { RequestDetailPage } from '../../pages/RequestDetailPage';
import { createApiClient } from '../../services/apiClient';

const requestId = '7b5b9f20-8d1d-4d3c-8e59-17e252c81401';
const base = 'https://api.example.test/api/v1';
const listResponse = {
  data: [
    {
      id: requestId,
      trackingNumber: 'UT-2026-001',
      requestType: 'Paper Setting & Marking Claim',
      status: 'UNDER_REVIEW',
      currentStageKey: 'HEAD_OF_DEPARTMENT',
      totalAmount: 1250,
      metadata: { courseCode: 'CS101', courseTitle: 'Programming' },
      createdAt: '2026-10-20T10:00:00.000Z',
    },
  ],
  meta: { total: 1, page: 1, limit: 10, totalPages: 1 },
};

function session(onUnauthorized = vi.fn()) {
  return {
    status: 'authenticated' as const,
    message: '',
    version: 1,
    client: createApiClient(
      base,
      () => 'memory-only-test-token',
      onUnauthorized,
    ),
  };
}

function renderWithSession(ui: ReactNode, initialEntry: string) {
  return render(
    <SessionContext.Provider value={session()}>
      <MemoryRouter initialEntries={[initialEntry]}>{ui}</MemoryRouter>
    </SessionContext.Provider>,
  );
}

function ok(value: unknown) {
  return new Response(JSON.stringify(value), { status: 200 });
}

afterEach(() => vi.unstubAllGlobals());

describe('authenticated request pages', () => {
  it('loads the authenticated request page with pagination and bearer auth', async () => {
    const fetcher = vi.fn().mockResolvedValue(ok(listResponse));
    vi.stubGlobal('fetch', fetcher);

    renderWithSession(<ApplicationsPage />, '/requests');

    expect(await screen.findByText('CS101 · Programming')).toBeInTheDocument();
    expect(screen.getByText('UT-2026-001')).toBeInTheDocument();
    expect(
      screen.getByText(
        (content) => content.replaceAll('\u00a0', ' ') === 'LKR 1,250.00',
      ),
    ).toBeInTheDocument();
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, options] = fetcher.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${base}/requests/my-requests?page=1&limit=10`);
    expect(options.headers).toEqual({
      Authorization: 'Bearer memory-only-test-token',
    });
  });

  it('loads detail, tracking and history as independent authenticated reads', async () => {
    const detail = {
      id: requestId,
      trackingNumber: 'UT-2026-001',
      status: 'UNDER_REVIEW',
      currentStageKey: 'HEAD_OF_DEPARTMENT',
      totalAmount: 1250,
      formData: {
        metadata: { academicYear: '2026', courseTitle: 'Programming' },
      },
      createdAt: '2026-10-20T10:00:00.000Z',
    };
    const tracking = {
      trackingNumber: 'UT-2026-001',
      requestType: 'Paper Marking Request',
      status: 'UNDER_REVIEW',
      totalAmount: 1250,
      returningOfficerId: null,
      currentStage: {
        key: 'HEAD_OF_DEPARTMENT',
        name: 'Head of Department',
        order: 1,
        assignedRole: 'HOD',
      },
      stages: [
        {
          key: 'HEAD_OF_DEPARTMENT',
          name: 'Head of Department',
          order: 1,
          requiredRole: 'HOD',
          status: 'IN_PROGRESS',
          actorName: null,
          enteredAt: '2026-10-20T10:00:00.000Z',
          completedAt: null,
          comments: '',
        },
      ],
    };
    const history = {
      requestId,
      trackingNumber: 'UT-2026-001',
      events: [
        {
          id: 'event-1',
          actionType: 'SUBMITTED',
          actorName: 'Lecturer',
          actorRole: 'LECTURER',
          previousStatus: null,
          newStatus: 'UNDER_REVIEW',
          comment: '',
          fieldDiff: { totalAmount: 1250, courseCode: 'CS101' },
          createdAt: '2026-10-20T10:00:00.000Z',
        },
      ],
    };
    const fetcher = vi.fn(
      (input: string | URL | Request, _options?: RequestInit) => {
        void _options;
        const url = String(input);
        if (url.endsWith(`/requests/paper-marking/${requestId}`))
          return Promise.resolve(ok(detail));
        if (url.endsWith(`/requests/${requestId}/tracking`))
          return Promise.resolve(ok(tracking));
        if (url.endsWith(`/requests/${requestId}/history`))
          return Promise.resolve(ok(history));
        if (new URL(url).pathname.endsWith('/auth/me'))
          return Promise.resolve(
            ok({
              id: 'lecturer-1',
              email: 'lecturer@example.test',
              fullName: 'Lecturer',
              role: 'LECTURER',
              departmentCode: 'ENG',
              departmentId: 'department-1',
            }),
          );
        return Promise.reject(new Error('Unexpected request'));
      },
    );
    vi.stubGlobal('fetch', fetcher);

    renderWithSession(
      <Routes>
        <Route path="/requests/:requestId" element={<RequestDetailPage />} />
      </Routes>,
      `/requests/${requestId}`,
    );

    expect(await screen.findByText('Course title')).toBeInTheDocument();
    expect(screen.getByText('Approval progress')).toBeInTheDocument();
    expect(
      await screen.findByText('Current stage: Head of Department'),
    ).toBeInTheDocument();
    expect(screen.getByText('Paper Marking Request')).toBeInTheDocument();
    expect(screen.getByText('SUBMITTED')).toBeInTheDocument();
    expect(
      screen.getByText('Initial state → UNDER REVIEW'),
    ).toBeInTheDocument();
    await screen.getByText('Changed fields').click();
    expect(screen.getByText('courseCode')).toBeInTheDocument();
    expect(screen.getByText('CS101')).toBeInTheDocument();
    expect(fetcher).toHaveBeenCalledTimes(4);
    expect(
      fetcher.mock.calls.some(([input]) =>
        new URL(String(input)).pathname.endsWith('/auth/me'),
      ),
    ).toBe(true);
    expect(
      fetcher.mock.calls.filter(([input]) =>
        new URL(String(input)).pathname.endsWith('/auth/me'),
      ),
    ).toHaveLength(1);
    for (const [, options] of fetcher.mock.calls) {
      expect(options?.headers).toEqual({
        Authorization: 'Bearer memory-only-test-token',
      });
    }
  });

  it('does not make API calls for an invalid request identifier', async () => {
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);

    renderWithSession(
      <Routes>
        <Route path="/requests/:requestId" element={<RequestDetailPage />} />
      </Routes>,
      '/requests/not-a-uuid',
    );

    expect(screen.getByText('Invalid request identifier')).toBeInTheDocument();
    await waitFor(() => expect(fetcher).not.toHaveBeenCalled());
  });

  it('shows a safe error state when the list endpoint is unauthorized', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValue(new Response('private error detail', { status: 401 }));
    vi.stubGlobal('fetch', fetcher);

    renderWithSession(<ApplicationsPage />, '/requests');

    expect(
      await screen.findByText(/session is no longer valid/i),
    ).toBeInTheDocument();
    expect(screen.queryByText('private error detail')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('shows an empty state for an empty verified response', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValue(
        ok({ data: [], meta: { total: 0, page: 1, limit: 10, totalPages: 0 } }),
      );
    vi.stubGlobal('fetch', fetcher);

    renderWithSession(<ApplicationsPage />, '/requests');

    expect(await screen.findByText('No requests found')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Prepare a new application' }),
    ).toHaveAttribute('href', '/requests/new');
  });

  it('moves between backend pages without mixing request results', async () => {
    const fetcher = vi.fn((input: string | URL | Request) => {
      const url = new URL(String(input));
      const page = Number(url.searchParams.get('page'));
      return Promise.resolve(
        ok({
          data: [
            {
              ...listResponse.data[0],
              trackingNumber: `UT-2026-00${page}`,
            },
          ],
          meta: { total: 2, page, limit: 10, totalPages: 2 },
        }),
      );
    });
    vi.stubGlobal('fetch', fetcher);

    renderWithSession(<ApplicationsPage />, '/requests');
    expect(await screen.findByText('UT-2026-001')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('UT-2026-002')).toBeInTheDocument();
    expect(screen.queryByText('UT-2026-001')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Previous' }));
    expect(await screen.findByText('UT-2026-001')).toBeInTheDocument();
    expect(
      fetcher.mock.calls.map(([url]) =>
        new URL(String(url)).searchParams.get('page'),
      ),
    ).toEqual(['1', '2', '1']);
  });

  it('renders expense particulars instead of paper structure for general reimbursement claims', async () => {
    const detail = {
      id: requestId,
      trackingNumber: 'UT-2026-GR2',
      status: 'UNDER_REVIEW',
      currentStageKey: 'HEAD_OF_DEPARTMENT',
      totalAmount: 3200,
      formData: {
        personal: {
          fullName: 'Dr. Hansana H.A.J.',
          designation: 'Senior Lecturer (Grade II)',
          department: 'EIE',
          staffId: 'ENG/AC/0101',
        },
        voucherDetails: {
          financialYear: '2026',
          programme: '02 — Academic & Teaching',
          expenditureItem: '1409 — Other Services',
          project: 'Faculty of Engineering',
          description: 'Workshop attendance and registration fees',
        },
        expenses: [
          {
            id: '1',
            date: '2026-11-15',
            description: 'Workshop registration fee',
            category: 'Workshop / Seminar Registration',
            receiptNumber: 'INV-42',
            amount: 3200,
          },
        ],
        supportingDocuments: [
          {
            name: 'workshop-receipt.pdf',
            url: '/api/v1/requests/documents/staff-1__workshop-receipt.pdf',
            documentType: 'RECEIPT',
          },
        ],
      },
      createdAt: '2026-11-15T10:00:00.000Z',
    };
    const tracking = {
      trackingNumber: 'UT-2026-GR2',
      requestType: 'General Reimbursement Claim',
      status: 'UNDER_REVIEW',
      totalAmount: 3200,
      returningOfficerId: null,
      currentStage: {
        key: 'HEAD_OF_DEPARTMENT',
        name: 'Head of the Department Recommendation',
        order: 1,
        assignedRole: 'HOD',
      },
      stages: [],
    };
    const history = {
      requestId,
      trackingNumber: 'UT-2026-GR2',
      events: [],
    };
    const fetcher = vi.fn((input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith(`/requests/paper-marking/${requestId}`))
        return Promise.resolve(ok(detail));
      if (url.endsWith(`/requests/${requestId}/tracking`))
        return Promise.resolve(ok(tracking));
      if (url.endsWith(`/requests/${requestId}/history`))
        return Promise.resolve(ok(history));
      return Promise.reject(new Error(`Unexpected request: ${url}`));
    });
    vi.stubGlobal('fetch', fetcher);

    renderWithSession(
      <Routes>
        <Route path="/requests/:requestId" element={<RequestDetailPage />} />
      </Routes>,
      `/requests/${requestId}`,
    );

    expect(await screen.findByText('Expense particulars')).toBeInTheDocument();
    expect(screen.getByText('02 — Academic & Teaching')).toBeInTheDocument();
    expect(screen.getByText('1409 — Other Services')).toBeInTheDocument();
    expect(
      screen.getByText('Workshop attendance and registration fees'),
    ).toBeInTheDocument();
    expect(screen.getByText('Workshop registration fee')).toBeInTheDocument();
    expect(screen.getByText('INV-42')).toBeInTheDocument();
    expect(screen.getByText('workshop-receipt.pdf')).toBeInTheDocument();
  });

  it('renders examination service details and duty table for examination duty claims', async () => {
    const detail = {
      id: requestId,
      trackingNumber: 'UT-2026-ED4',
      status: 'UNDER_REVIEW',
      currentStageKey: 'HEAD_OF_DEPARTMENT',
      totalAmount: 1500,
      formData: {
        personal: {
          fullName: 'Dr. Hansana H.A.J.',
          designation: 'Senior Lecturer (Grade II)',
          department: 'EIE',
          staffId: 'ENG/AC/0101',
          address: 'Faculty of Engineering, Hapugala, Galle',
        },
        serviceDetails: {
          financialYear: '2026',
          position: 'Chief Hall Supervisor',
          examination: 'End Semester Examination — Semester 5',
          examinationCentreHall: 'Faculty of Engineering — Hall A',
          dutyPerformed: 'Hall Supervisor',
        },
        duties: [
          {
            id: '1',
            date: '2026-11-20',
            duty: 'EC5060 Hall A Supervision',
            startTime: '09:00',
            endTime: '12:00',
            dutyType: 'Hall Supervisor',
            remarks: 'Morning session',
            amount: 1500,
          },
        ],
        supportingDocuments: [],
      },
      createdAt: '2026-11-20T10:00:00.000Z',
    };
    const tracking = {
      trackingNumber: 'UT-2026-ED4',
      requestType: 'Examination Duty Reimbursement Claim',
      status: 'UNDER_REVIEW',
      totalAmount: 1500,
      returningOfficerId: null,
      currentStage: {
        key: 'HEAD_OF_DEPARTMENT',
        name: 'Head of the Department Recommendation',
        order: 1,
        assignedRole: 'HOD',
      },
      stages: [],
    };
    const history = {
      requestId,
      trackingNumber: 'UT-2026-ED4',
      events: [],
    };
    const fetcher = vi.fn((input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith(`/requests/paper-marking/${requestId}`))
        return Promise.resolve(ok(detail));
      if (url.endsWith(`/requests/${requestId}/tracking`))
        return Promise.resolve(ok(tracking));
      if (url.endsWith(`/requests/${requestId}/history`))
        return Promise.resolve(ok(history));
      return Promise.reject(new Error(`Unexpected request: ${url}`));
    });
    vi.stubGlobal('fetch', fetcher);

    renderWithSession(
      <Routes>
        <Route path="/requests/:requestId" element={<RequestDetailPage />} />
      </Routes>,
      `/requests/${requestId}`,
    );

    expect(
      await screen.findByText('Examination duty particulars'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Faculty of Engineering, Hapugala, Galle'),
    ).toBeInTheDocument();
    expect(screen.getByText('Chief Hall Supervisor')).toBeInTheDocument();
    expect(
      screen.getByText('End Semester Examination — Semester 5'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Faculty of Engineering — Hall A'),
    ).toBeInTheDocument();
    expect(screen.getByText('EC5060 Hall A Supervision')).toBeInTheDocument();
  });

  it('displays personal reference titles for submitted and draft requests across all claim types', async () => {
    const fetcher = vi.fn().mockResolvedValue(
      ok({
        data: [
          {
            id: requestId,
            trackingNumber: 'UT-2026-GR3',
            requestType: 'General Reimbursement Claim',
            requestTypeCode: 'GENERAL_REIMBURSEMENT',
            referenceTitle: 'Galle to Jaffna Travel Expenses',
            status: 'UNDER_REVIEW',
            currentStageKey: 'HEAD_OF_DEPARTMENT',
            totalAmount: 4500,
            metadata: {},
            createdAt: '2026-11-15T10:00:00.000Z',
          },
          {
            id: '8c6c0a31-9e2e-4e4d-9f60-28f363d92512',
            trackingNumber: 'UT-2026-ED3',
            requestType: 'Examination Duty Reimbursement Claim',
            requestTypeCode: 'EXAMINATION_DUTY',
            referenceTitle: 'Semester 5 Exam Invigilation',
            status: 'DRAFT',
            currentStageKey: 'DRAFT',
            totalAmount: 1500,
            metadata: {},
            createdAt: '2026-11-16T10:00:00.000Z',
          },
        ],
        meta: { total: 2, page: 1, limit: 10, totalPages: 1 },
      }),
    );
    vi.stubGlobal('fetch', fetcher);

    renderWithSession(<ApplicationsPage />, '/requests');

    expect(
      await screen.findByRole('link', {
        name: 'Galle to Jaffna Travel Expenses',
      }),
    ).toHaveAttribute('href', `/requests/${requestId}`);
    expect(
      screen.getByRole('link', { name: 'Semester 5 Exam Invigilation' }),
    ).toHaveAttribute(
      'href',
      '/requests/new/examination-duty?draftId=8c6c0a31-9e2e-4e4d-9f60-28f363d92512',
    );
    expect(
      screen.getByText(/Resume draft · Examination Duty Reimbursement Claim/),
    ).toBeInTheDocument();
  });

  it('shows Edit & resubmit link for returned general reimbursement and examination duty claims', async () => {
    const grId = '11111111-1111-4111-8111-111111111111';
    const edId = '22222222-2222-4222-8222-222222222222';
    const fetcher = vi.fn((input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith('/auth/me')) {
        return Promise.resolve(
          ok({
            id: 'staff-1',
            email: 'lecturer@eng.ruh.ac.lk',
            fullName: 'Dr. Hansana',
            role: 'LECTURER',
            staffId: 'ENG/AC/0101',
            designation: 'Senior Lecturer',
            departmentCode: 'EIE',
          }),
        );
      }
      if (url.endsWith(`/requests/paper-marking/${grId}`)) {
        return Promise.resolve(
          ok({
            id: grId,
            trackingNumber: 'UT-2026-GR-RET',
            status: 'RETURNED_FOR_CORRECTION',
            currentStageKey: 'LECTURER_CORRECTION',
            totalAmount: 3200,
            formData: {
              expenses: [{ id: '1', description: 'Receipt', amount: 3200 }],
              supportingDocuments: [],
            },
            createdAt: '2026-11-15T10:00:00.000Z',
          }),
        );
      }
      if (url.endsWith(`/requests/${grId}/tracking`)) {
        return Promise.resolve(
          ok({
            trackingNumber: 'UT-2026-GR-RET',
            requestType: 'General Reimbursement Claim',
            status: 'RETURNED_FOR_CORRECTION',
            totalAmount: 3200,
            returningOfficerId: 'hod-1',
            currentStage: {
              key: 'LECTURER_CORRECTION',
              name: 'Lecturer Correction',
              order: 0,
              assignedRole: 'LECTURER',
            },
            stages: [],
          }),
        );
      }
      if (url.endsWith(`/requests/${grId}/history`)) {
        return Promise.resolve(
          ok({ requestId: grId, trackingNumber: 'UT-2026-GR-RET', events: [] }),
        );
      }
      if (url.endsWith(`/requests/paper-marking/${edId}`)) {
        return Promise.resolve(
          ok({
            id: edId,
            trackingNumber: 'UT-2026-ED-RET',
            status: 'RETURNED_FOR_CORRECTION',
            currentStageKey: 'LECTURER_CORRECTION',
            totalAmount: 1500,
            formData: {
              duties: [{ id: '1', duty: 'Hall A', amount: 1500 }],
              supportingDocuments: [],
            },
            createdAt: '2026-11-16T10:00:00.000Z',
          }),
        );
      }
      if (url.endsWith(`/requests/${edId}/tracking`)) {
        return Promise.resolve(
          ok({
            trackingNumber: 'UT-2026-ED-RET',
            requestType: 'Examination Duty Reimbursement Claim',
            status: 'RETURNED_FOR_CORRECTION',
            totalAmount: 1500,
            returningOfficerId: 'hod-1',
            currentStage: {
              key: 'LECTURER_CORRECTION',
              name: 'Lecturer Correction',
              order: 0,
              assignedRole: 'LECTURER',
            },
            stages: [],
          }),
        );
      }
      if (url.endsWith(`/requests/${edId}/history`)) {
        return Promise.resolve(
          ok({ requestId: edId, trackingNumber: 'UT-2026-ED-RET', events: [] }),
        );
      }
      return Promise.reject(new Error(`Unexpected request: ${url}`));
    });
    vi.stubGlobal('fetch', fetcher);

    const firstRender = renderWithSession(
      <Routes>
        <Route path="/requests/:requestId" element={<RequestDetailPage />} />
      </Routes>,
      `/requests/${grId}`,
    );

    const grLink = await screen.findByRole('link', { name: /Edit & resubmit/i });
    expect(grLink).toHaveAttribute(
      'href',
      `/requests/new/general-reimbursement?correctionId=${grId}`,
    );
    firstRender.unmount();

    renderWithSession(
      <Routes>
        <Route path="/requests/:requestId" element={<RequestDetailPage />} />
      </Routes>,
      `/requests/${edId}`,
    );

    const edLink = await screen.findByRole('link', { name: /Edit & resubmit/i });
    expect(edLink).toHaveAttribute(
      'href',
      `/requests/new/examination-duty?correctionId=${edId}`,
    );
  });
});
