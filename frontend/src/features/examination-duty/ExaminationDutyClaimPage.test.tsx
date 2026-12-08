import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SessionContext } from '../../auth/session';
import { createApiClient } from '../../services/apiClient';
import { ExaminationDutyClaimPage } from './ExaminationDutyClaimPage';

const base = 'https://api.example.test/api/v1';
const draftId = '8c6c0a31-9e2e-4e4d-9f60-28f363d92512';

const lecturerProfile = {
  id: 'staff-1',
  email: 'lecturer@eng.ruh.ac.lk',
  fullName: 'Dr. Hansana H.A.J.',
  role: 'LECTURER',
  designation: 'Senior Lecturer (Grade II)',
  staffId: 'ENG/AC/0101',
  departmentCode: 'EIE',
  departmentId: 'dept-1',
};

const dropdownResponse = {
  designations: ['Senior Lecturer (Grade II)', 'Professor'],
  departments: [
    {
      code: 'EIE',
      name: 'Department of Electrical and Information Engineering',
      label: 'EIE — Department of Electrical and Information Engineering',
    },
  ],
  staffMembers: [],
  dutyTypes: ['Chief Invigilator', 'Invigilator', 'Hall Supervisor'],
  documentCategories: [
    {
      value: 'APPOINTMENT_LETTER',
      label: 'Invigilation / Duty Appointment Letter',
    },
  ],
  userDepartmentCode: 'EIE',
};

function ok(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), { status });
}

function renderForm(initialEntry = '/requests/new/examination-duty') {
  const client = createApiClient(base, () => 'test-token', vi.fn());
  return render(
    <SessionContext.Provider
      value={{
        status: 'authenticated',
        message: '',
        client,
        version: 1,
      }}
    >
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route
            path="/requests/new/examination-duty"
            element={<ExaminationDutyClaimPage />}
          />
          <Route
            path="/requests/:requestId"
            element={<p>Submitted duty destination</p>}
          />
        </Routes>
      </MemoryRouter>
    </SessionContext.Provider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('ExaminationDutyClaimPage', () => {
  it('validates duty time ranges and submits an examination duty claim', async () => {
    const user = userEvent.setup();
    const fetcher = vi.fn(
      (input: string | URL | Request, options?: RequestInit) => {
        const url = String(input);
        if (url.endsWith('/auth/me'))
          return Promise.resolve(ok(lecturerProfile));
        if (url.endsWith('/requests/examination-duty/options/form-dropdowns'))
          return Promise.resolve(ok(dropdownResponse));
        if (
          url.includes('/requests/examination-duty/submit') &&
          options?.method === 'POST'
        ) {
          return Promise.resolve(
            ok(
              {
                id: draftId,
                trackingNumber: 'UT-2026-ED1',
                status: 'UNDER_REVIEW',
                totalAmount: 1500,
                formData: {},
              },
              201,
            ),
          );
        }
        return Promise.reject(new Error(`Unexpected request: ${url}`));
      },
    );
    vi.stubGlobal('fetch', fetcher);

    renderForm();

    await waitFor(() =>
      expect(screen.getByLabelText(/^Full name/)).toHaveValue(
        'Dr. Hansana H.A.J.',
      ),
    );
    await user.type(
      screen.getByLabelText(/^My Reference Title/),
      'Semester 5 Hall A Invigilation',
    );

    await user.click(
      screen.getByRole('button', { name: 'Next: Duty details' }),
    );

    await user.type(
      screen.getByLabelText('Date for duty entry 1'),
      '2026-11-20',
    );
    await user.type(
      screen.getByLabelText('Examination duty for entry 1'),
      'EC5060 Invigilation',
    );
    await user.type(
      screen.getByLabelText('Start time for duty entry 1'),
      '12:00',
    );
    await user.type(
      screen.getByLabelText('End time for duty entry 1'),
      '09:00',
    );
    await user.type(
      screen.getByLabelText('Payment amount in LKR for duty entry 1'),
      '1500',
    );
    await user.selectOptions(
      screen.getByLabelText('Duty type for entry 1'),
      'Chief Invigilator',
    );

    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(
      screen.getByText(
        /end time \(09:00\) must be after start time \(12:00\)/i,
      ),
    ).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Start time for duty entry 1'));
    await user.type(
      screen.getByLabelText('Start time for duty entry 1'),
      '09:00',
    );
    await user.clear(screen.getByLabelText('End time for duty entry 1'));
    await user.type(
      screen.getByLabelText('End time for duty entry 1'),
      '12:00',
    );

    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await user.click(
      screen.getByLabelText(/I declare that the information provided/),
    );
    await user.click(
      screen.getByRole('button', { name: 'Submit Application →' }),
    );

    expect(
      await screen.findByText('Submitted duty destination'),
    ).toBeInTheDocument();

    const submitCall = fetcher.mock.calls.find(([url]) =>
      String(url).includes('/requests/examination-duty/submit'),
    );
    expect(submitCall).toBeDefined();
    const body = JSON.parse(String(submitCall?.[1]?.body)) as {
      personal?: { referenceTitle?: string };
      duties: Array<{
        duty: string;
        startTime: string;
        endTime: string;
        dutyType: string;
        amount: number;
      }>;
    };
    expect(body.personal?.referenceTitle).toBe(
      'Semester 5 Hall A Invigilation',
    );
    expect(body.duties).toEqual([
      expect.objectContaining({
        duty: 'EC5060 Invigilation',
        startTime: '09:00',
        endTime: '12:00',
        dutyType: 'Chief Invigilator',
        amount: 1500,
      }),
    ]);
  });

  it('resumes an existing examination duty draft from ?draftId', async () => {
    const fetcher = vi.fn((input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith('/auth/me')) return Promise.resolve(ok(lecturerProfile));
      if (url.endsWith('/requests/examination-duty/options/form-dropdowns'))
        return Promise.resolve(ok(dropdownResponse));
      if (url.endsWith(`/requests/examination-duty/${draftId}`)) {
        return Promise.resolve(
          ok({
            id: draftId,
            trackingNumber: 'UT-2026-ED-DRAFT',
            status: 'DRAFT',
            totalAmount: 2000,
            formData: {
              personal: {
                fullName: 'Dr. Duty Draft',
                designation: 'Professor',
                department: 'EIE',
                staffId: 'ENG/AC/0101',
              },
              duties: [
                {
                  id: '1',
                  date: '2026-11-22',
                  duty: 'Hall A Supervision',
                  startTime: '13:30',
                  endTime: '16:30',
                  amount: 2000,
                  dutyType: 'Hall Supervisor',
                },
              ],
              supportingDocuments: [],
              declaration: false,
            },
          }),
        );
      }
      return Promise.reject(new Error(`Unexpected request: ${url}`));
    });
    vi.stubGlobal('fetch', fetcher);

    renderForm(`/requests/new/examination-duty?draftId=${draftId}`);

    expect(
      await screen.findByText(/Resumed draft UT-2026-ED-DRAFT/),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^Full name/)).toHaveValue('Dr. Duty Draft');
  });
});
