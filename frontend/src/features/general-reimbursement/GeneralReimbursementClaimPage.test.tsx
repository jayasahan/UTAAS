import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SessionContext } from '../../auth/session';
import { createApiClient } from '../../services/apiClient';
import { GeneralReimbursementClaimPage } from './GeneralReimbursementClaimPage';

const base = 'https://api.example.test/api/v1';
const draftId = '7b5b9f20-8d1d-4d3c-8e59-17e252c81401';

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
  staffMembers: [
    {
      staffId: 'ENG/AC/0101',
      fullName: 'Dr. Hansana H.A.J.',
      email: 'lecturer@eng.ruh.ac.lk',
      designation: 'Senior Lecturer (Grade II)',
      departmentCode: 'EIE',
      departmentName: 'Department of Electrical and Information Engineering',
    },
  ],
  financialYears: ['2026', '2025', '2024'],
  expenseCategories: ['Travel & Subsistence', 'Laboratory & Consumables'],
  documentCategories: [
    { value: 'RECEIPT', label: 'Official Payment Receipt' },
    { value: 'TAX_INVOICE', label: 'Tax Invoice / Bill' },
  ],
  userDepartmentCode: 'EIE',
};

function ok(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), { status });
}

function renderForm(initialEntry = '/requests/new/general-reimbursement') {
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
            path="/requests/new/general-reimbursement"
            element={<GeneralReimbursementClaimPage />}
          />
          <Route
            path="/requests/:requestId"
            element={<p>Submitted detail destination</p>}
          />
        </Routes>
      </MemoryRouter>
    </SessionContext.Provider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('GeneralReimbursementClaimPage', () => {
  it('prefills profile, saves a draft, uploads a document, and submits the claim', async () => {
    const user = userEvent.setup();
    const fetcher = vi.fn(
      (input: string | URL | Request, options?: RequestInit) => {
        const url = String(input);
        if (url.endsWith('/auth/me'))
          return Promise.resolve(ok(lecturerProfile));
        if (
          url.endsWith('/requests/general-reimbursement/options/form-dropdowns')
        )
          return Promise.resolve(ok(dropdownResponse));
        if (
          url.includes('/requests/general-reimbursement/draft') &&
          options?.method === 'POST'
        ) {
          return Promise.resolve(
            ok(
              {
                id: draftId,
                trackingNumber: 'UT-2026-GR1',
                status: 'DRAFT',
                totalAmount: 4500.5,
                formData: {},
              },
              201,
            ),
          );
        }
        if (url.endsWith('/requests/upload') && options?.method === 'POST') {
          return Promise.resolve(
            ok(
              {
                name: 'receipt.pdf',
                url: '/api/v1/requests/documents/staff-1__receipt.pdf',
                documentType: 'RECEIPT',
                size: 1024,
                mimetype: 'application/pdf',
              },
              201,
            ),
          );
        }
        if (
          url.includes('/requests/general-reimbursement/submit') &&
          options?.method === 'POST'
        ) {
          return Promise.resolve(
            ok(
              {
                id: draftId,
                trackingNumber: 'UT-2026-GR1',
                status: 'UNDER_REVIEW',
                totalAmount: 4500.5,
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
      'Lab Consumables Nov 2026',
    );

    await user.click(
      screen.getByRole('button', { name: 'Next: Claim details' }),
    );

    // Step 2 must block advancing until voucher details are completed
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByText('Enter the financial year.')).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Supporting documents' }),
    ).not.toBeInTheDocument();

    await user.type(screen.getByLabelText(/^Financial year/), '2026');
    await user.type(
      screen.getByLabelText(/^Programme/),
      '02 — Academic & Teaching',
    );
    await user.type(
      screen.getByLabelText(/^Expenditure item/),
      '1201 — Laboratory Consumables',
    );
    await user.type(
      screen.getByLabelText(/^Project/),
      'Faculty of Engineering',
    );
    expect(screen.queryByLabelText(/^Payable to/)).not.toBeInTheDocument();
    await user.type(
      screen.getByLabelText(/^Description/),
      'Reimbursement for approved lab consumables purchase',
    );

    await user.type(
      screen.getByLabelText('Date for expense entry 1'),
      '2026-11-15',
    );
    await user.type(
      screen.getByLabelText('Expense description for entry 1'),
      'Lab consumables',
    );
    await user.selectOptions(
      screen.getByLabelText('Category for expense entry 1'),
      'Laboratory & Consumables',
    );
    await user.type(
      screen.getByLabelText('Amount (LKR) for expense entry 1'),
      '4500.50',
    );

    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(
      await screen.findByText(/Draft saved \(UT-2026-GR1\)/),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Continue' }));

    // Step 3 must block advancing until at least one supporting document is uploaded
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(
      screen.getByText(/Upload at least one supporting document/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'Review & Submit' }),
    ).not.toBeInTheDocument();

    const file = new File(['receipt-bytes'], 'receipt.pdf', {
      type: 'application/pdf',
    });
    fireEvent.change(screen.getByLabelText('Select supporting documents'), {
      target: { files: [file] },
    });
    await user.click(screen.getByRole('button', { name: 'Upload' }));
    expect(
      await screen.findByText(/Server upload confirmed/),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByText('02 — Academic & Teaching')).toBeInTheDocument();
    expect(
      screen.getByText('1201 — Laboratory Consumables'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Reimbursement for approved lab consumables purchase'),
    ).toBeInTheDocument();
    await user.click(
      screen.getByLabelText(/I declare that the information provided/),
    );
    await user.click(
      screen.getByRole('button', { name: 'Submit Application →' }),
    );

    expect(
      await screen.findByText('Submitted detail destination'),
    ).toBeInTheDocument();

    const submitCall = fetcher.mock.calls.find(([url]) =>
      String(url).includes('/requests/general-reimbursement/submit'),
    );
    expect(submitCall).toBeDefined();
    expect(String(submitCall?.[0])).toContain(`draftId=${draftId}`);
    const body = JSON.parse(String(submitCall?.[1]?.body)) as {
      personal?: { referenceTitle?: string };
      voucherDetails?: {
        financialYear?: string;
        programme?: string;
        expenditureItem?: string;
        project?: string;
        description?: string;
      };
      expenses: Array<{
        description: string;
        amount: number;
        category?: string;
      }>;
      supportingDocuments: Array<{ name: string }>;
      declaration: boolean;
    };
    expect(body.personal?.referenceTitle).toBe('Lab Consumables Nov 2026');
    expect(body.voucherDetails).toEqual({
      financialYear: '2026',
      programme: '02 — Academic & Teaching',
      expenditureItem: '1201 — Laboratory Consumables',
      project: 'Faculty of Engineering',
      description: 'Reimbursement for approved lab consumables purchase',
    });
    expect(body.declaration).toBe(true);
    expect(body.expenses).toEqual([
      expect.objectContaining({
        description: 'Lab consumables',
        amount: 4500.5,
        category: 'Laboratory & Consumables',
      }),
    ]);
    expect(body.supportingDocuments).toHaveLength(1);
  });

  it('resumes a saved general reimbursement draft from ?draftId', async () => {
    const user = userEvent.setup();
    const fetcher = vi.fn((input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith('/auth/me')) return Promise.resolve(ok(lecturerProfile));
      if (
        url.endsWith('/requests/general-reimbursement/options/form-dropdowns')
      )
        return Promise.resolve(ok(dropdownResponse));
      if (url.endsWith(`/requests/general-reimbursement/${draftId}`)) {
        return Promise.resolve(
          ok({
            id: draftId,
            trackingNumber: 'UT-2026-GR-DRAFT',
            status: 'DRAFT',
            totalAmount: 1800,
            formData: {
              personal: {
                fullName: 'Dr. Saved Applicant',
                designation: 'Professor',
                department: 'EIE',
                staffId: 'ENG/AC/0101',
              },
              voucherDetails: {
                financialYear: '2026',
                programme: '01 — Administration',
                expenditureItem: '1101 — Travelling',
                project: 'Faculty Development',
                description: 'Conference travel reimbursement',
              },
              expenses: [
                {
                  id: '1',
                  date: '2026-11-10',
                  description: 'Conference travel',
                  category: 'Travel & Subsistence',
                  amount: 1800,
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

    renderForm(`/requests/new/general-reimbursement?draftId=${draftId}`);

    expect(
      await screen.findByText(/Resumed draft UT-2026-GR-DRAFT/),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^Full name/)).toHaveValue(
      'Dr. Saved Applicant',
    );

    await user.click(
      screen.getByRole('button', { name: 'Next: Claim details' }),
    );
    expect(screen.getByLabelText(/^Financial year/)).toHaveValue('2026');
    expect(screen.getByLabelText(/^Programme/)).toHaveValue(
      '01 — Administration',
    );
    expect(screen.getByLabelText(/^Expenditure item/)).toHaveValue(
      '1101 — Travelling',
    );
    expect(screen.getByLabelText(/^Project/)).toHaveValue(
      'Faculty Development',
    );
    expect(screen.getByLabelText(/^Description/)).toHaveValue(
      'Conference travel reimbursement',
    );
  });

  it('loads a returned general reimbursement claim from ?correctionId, saves corrections, and resubmits', async () => {
    const user = userEvent.setup();
    const calls: { url: string; method: string; body?: unknown }[] = [];
    const fetcher = vi.fn(
      async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? 'GET';
        calls.push({
          url,
          method,
          body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
        });
        if (url.endsWith('/auth/me')) return ok(lecturerProfile);
        if (
          url.endsWith('/requests/general-reimbursement/options/form-dropdowns')
        )
          return ok(dropdownResponse);
        if (
          method === 'GET' &&
          url.endsWith(`/requests/general-reimbursement/${draftId}`)
        ) {
          return ok({
            id: draftId,
            trackingNumber: 'UT-2026-GR-RET',
            status: 'RETURNED_FOR_CORRECTION',
            totalAmount: 1800,
            formData: {
              personal: {
                fullName: 'Dr. Returned Applicant',
                designation: 'Professor',
                department: 'EIE',
                staffId: 'ENG/AC/0101',
              },
              voucherDetails: {
                financialYear: '2026',
                programme: '01 — Administration',
                expenditureItem: '1101 — Travelling',
                project: 'Faculty Development',
                description: 'Conference travel reimbursement',
              },
              expenses: [
                {
                  id: '1',
                  date: '2026-11-10',
                  description: 'Conference travel',
                  category: 'Travel & Subsistence',
                  amount: 1800,
                },
              ],
              supportingDocuments: [
                {
                  name: 'receipt.pdf',
                  url: '/api/v1/requests/documents/staff-1__receipt.pdf',
                  documentType: 'RECEIPT',
                },
              ],
              declaration: false,
            },
          });
        }
        if (
          method === 'POST' &&
          url.includes(`/requests/general-reimbursement/draft?draftId=${draftId}`)
        ) {
          return ok({
            id: draftId,
            trackingNumber: 'UT-2026-GR-RET',
            status: 'RETURNED_FOR_CORRECTION',
            totalAmount: 1800,
            formData: {},
          });
        }
        if (
          method === 'POST' &&
          url.endsWith(`/requests/${draftId}/actions`)
        ) {
          return ok({
            id: draftId,
            trackingNumber: 'UT-2026-GR-RET',
            status: 'UNDER_REVIEW',
            totalAmount: 1800,
            formData: {},
          });
        }
        return Promise.reject(new Error(`Unexpected request: ${method} ${url}`));
      },
    );
    vi.stubGlobal('fetch', fetcher);

    renderForm(`/requests/new/general-reimbursement?correctionId=${draftId}`);

    expect(
      await screen.findByText(/Loaded returned claim UT-2026-GR-RET for correction/),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: 'Next: Claim details' }),
    );
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await user.click(screen.getByRole('button', { name: 'Continue' }));

    await user.type(
      screen.getByLabelText('Applicant remarks (optional)'),
      'Updated receipt attached',
    );
    await user.click(
      screen.getByLabelText(
        'I declare that the information provided is accurate and supported by valid documents.',
      ),
    );

    await user.click(
      screen.getByRole('button', { name: 'Resubmit Application →' }),
    );

    expect(
      await screen.findByText('Submitted detail destination'),
    ).toBeInTheDocument();
    const actionCall = calls.find((c) =>
      c.url.endsWith(`/requests/${draftId}/actions`),
    );
    expect(actionCall?.body).toEqual({
      action: 'RESUBMIT',
      comments: 'Updated receipt attached',
    });
  });
});
