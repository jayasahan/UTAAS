import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { SessionContext } from '../../auth/session';
import { ApiError, type ApiClient } from '../../services/apiClient';
import { academicOptionsFixture } from '../../test/academicOptionsFixture';
import { PaperMarkingClaimPage } from './PaperMarkingClaimPage';

const profile = {
  id: 'lecturer-1',
  fullName: 'Verified Lecturer',
  email: 'lecturer@example.test',
  role: 'LECTURER',
  departmentId: 'verified-department',
  departmentCode: 'ENG',
};
function savedForm() {
  return {
    personal: {
      fullName: 'Saved Lecturer',
      designation: 'Lecturer',
      department: 'ENG',
      staffId: 'STAFF-1',
      referenceTitle: '',
    },
    metadata: {
      academicYear: '2024/2025',
      semester: 'Semester 5',
      degreeProgramme: 'BSc',
      courseCode: 'EC5060',
      courseTitle: 'Software Engineering',
      examType: 'Final',
      examinerRole: 'First Examiner',
    },
    papers: [
      {
        id: 'saved-row',
        title: 'Saved paper',
        durationHours: 3,
        settingCount: 1,
        moderationCount: 0,
        translationCount: 0,
        scriptCount: 0,
        secondMarkingCount: 0,
        assessmentUnit: 'candidates',
        assessmentQuantity: 0,
      },
    ],
    supportingDocuments: [],
    declaration: false,
  };
}
function clientFor(
  options: {
    dropdowns?: () => unknown | Promise<unknown>;
    draft?: ReturnType<typeof savedForm>;
    staff?: typeof profile;
  } = {},
): ApiClient {
  return {
    get: vi.fn(async (path, decode) => {
      if (path === '/auth/me') return decode(options.staff ?? profile);
      if (path === '/requests/paper-marking/options/form-dropdowns')
        return decode(
          await (options.dropdowns
            ? options.dropdowns()
            : academicOptionsFixture),
        );
      if (path === '/requests/paper-marking/saved-claim')
        return decode({
          id: 'saved-claim',
          trackingNumber: 'UT-DRAFT-1',
          status: 'DRAFT',
          totalAmount: 1200,
          formData: options.draft,
        });
      if (path.endsWith('/paper-structure'))
        return decode({
          exists: false,
          message: 'No examination structure registered yet.',
        });
      if (path.endsWith('/rates/circular'))
        return decode({ circularReference: 'TEST-ONLY', rates: {} });
      throw new Error(`Unexpected test path: ${path}`);
    }),
    post: vi.fn(async (_path, body, decode) =>
      decode({
        id: 'saved-claim',
        trackingNumber: 'UT-DRAFT-1',
        status: 'DRAFT',
        totalAmount: 1200,
        formData: body,
      }),
    ),
    upload: vi.fn(),
  };
}
function page(client: ApiClient, draft = false) {
  return (
    <SessionContext.Provider
      value={{ status: 'authenticated', message: '', client, version: 1 }}
    >
      <MemoryRouter
        initialEntries={[
          draft ? '/requests/new?draftId=saved-claim' : '/requests/new',
        ]}
      >
        <PaperMarkingClaimPage />
      </MemoryRouter>
    </SessionContext.Provider>
  );
}
function mount(client: ApiClient, draft = false) {
  return render(page(client, draft));
}
async function openAcademicFields(
  user: ReturnType<typeof userEvent.setup>,
  draft = false,
) {
  await screen.findByDisplayValue(
    draft ? 'Saved Lecturer' : 'Verified Lecturer',
  );
  if (!draft) {
    await user.type(screen.getByLabelText(/^Designation/), 'Lecturer');
    await user.type(screen.getByLabelText(/^Staff ID/), 'STAFF-1');
    await user.clear(screen.getByLabelText(/^Department/));
    await user.type(
      screen.getByLabelText(/^Department/),
      'Local department edit',
    );
  }
  await user.click(screen.getByRole('button', { name: 'Continue →' }));
}
async function choose(
  user: ReturnType<typeof userEvent.setup>,
  label: string,
  value: string,
) {
  const control = screen.getByRole('combobox', {
    name: new RegExp(`^${label}`),
  });
  await waitFor(() => expect(control).toBeEnabled());
  await user.selectOptions(control, value);
}

describe('academic dropdowns in the claim form', () => {
  it('uses backend options, scopes queries to the profile, allows multi-semester/multi-course rows and saves DTO-compatible values', async () => {
    const user = userEvent.setup();
    const client = clientFor();
    mount(client);
    await openAcademicFields(user);
    expect(
      screen.queryByRole('combobox', { name: /^Semester \*/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('combobox', { name: /^Course code/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('combobox', { name: /^Course title/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('combobox', { name: /^Examination type \*/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('combobox', { name: /^Examiner role/ }),
    ).not.toBeInTheDocument();
    const firstHeaderRow = screen
      .getByRole('table', { name: 'Paper payment details' })
      .querySelector('thead tr');
    expect(
      Array.from(firstHeaderRow?.querySelectorAll('th') ?? []).map((th) =>
        th.textContent?.trim(),
      ),
    ).toEqual([
      'Semester',
      'Title of paper',
      'Examination type',
      'Setting / Moderating / Translating',
      'Marking scripts',
      'Assessing Practical / Clinical / Oral',
      'Total estimate (LKR)',
      'Actions',
    ]);
    await choose(user, 'Academic year', '2024/2025');
    await choose(user, 'Degree programme', 'BSc');

    await choose(user, 'Semester — paper 1', 'Semester 5');
    const row1Course = screen.getByRole('combobox', {
      name: 'Select course for paper 1',
    });
    await waitFor(() => expect(row1Course).toBeEnabled());
    await user.selectOptions(row1Course, 'EC5060');
    expect(screen.getByLabelText(/^Title of paper — paper 1/)).toHaveValue(
      'EC5060 — Software Engineering',
    );
    await user.selectOptions(row1Course, 'EC5070');
    expect(screen.getByLabelText(/^Title of paper — paper 1/)).toHaveValue(
      'EC5070 — Computer Networks',
    );
    await choose(user, 'Examination type — paper 1', 'Final');
    await choose(user, 'Duration', '3');
    await user.clear(screen.getByLabelText(/^Papers set — paper 1/));
    await user.type(screen.getByLabelText(/^Papers set — paper 1/), '1');

    // Add a second paper row from a different semester in the same claim
    await user.click(screen.getByRole('button', { name: '+ Add paper row' }));
    await choose(user, 'Semester — paper 2', 'Semester 6');
    const row2Course = screen.getByRole('combobox', {
      name: 'Select course for paper 2',
    });
    await waitFor(() => expect(row2Course).toBeEnabled());
    await user.selectOptions(row2Course, 'EC6010');
    expect(screen.getByLabelText(/^Title of paper — paper 2/)).toHaveValue(
      'EC6010 — Operating Systems',
    );
    await choose(
      user,
      'Examination type — paper 2',
      'End Semester Examination',
    );
    await user.selectOptions(
      screen.getByRole('combobox', { name: /^Duration \(hours\) — paper 2/ }),
      '3',
    );
    await user.clear(screen.getByLabelText(/^Papers set — paper 2/));
    await user.type(screen.getByLabelText(/^Papers set — paper 2/), '1');

    expect(client.get).toHaveBeenCalledWith(
      '/requests/paper-marking/options/form-dropdowns',
      expect.any(Function),
      expect.any(AbortSignal),
      { departmentId: 'verified-department' },
    );
    expect(
      within(row1Course).queryByRole('option', {
        name: /EC6010/,
      }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    await screen.findByText(/Draft saved on the server/);
    expect(vi.mocked(client.post).mock.calls[0]?.[1]).toMatchObject({
      metadata: {
        semester: 'Semester 5',
        examType: 'Final',
        courseCode: 'EC5070',
        courseTitle: 'Computer Networks',
      },
      papers: [
        {
          semester: 'Semester 5',
          courseCode: 'EC5070',
          courseTitle: 'Computer Networks',
          title: 'EC5070 — Computer Networks',
          examType: 'Final',
          durationHours: 3,
        },
        {
          semester: 'Semester 6',
          courseCode: 'EC6010',
          courseTitle: 'Operating Systems',
          title: 'EC6010 — Operating Systems',
          examType: 'End Semester Examination',
          durationHours: 3,
        },
      ],
    });
  });

  it('clears course selections on rows when year, programme, or row semester changes', async () => {
    const user = userEvent.setup();
    mount(clientFor());
    await openAcademicFields(user);
    await choose(user, 'Academic year', '2024/2025');
    await choose(user, 'Degree programme', 'BSc');
    await choose(user, 'Semester — paper 1', 'Semester 5');
    for (const [parent, next] of [
      ['Academic year', '2023/2024'],
      ['Degree programme', 'Postgraduate Engineering'],
      ['Semester — paper 1', 'Semester 6'],
    ]) {
      const courseSelect = screen.getByRole('combobox', {
        name: 'Select course for paper 1',
      });
      await waitFor(() => expect(courseSelect).toBeEnabled());
      await user.selectOptions(courseSelect, 'EC5060');
      expect(screen.getByLabelText(/^Title of paper — paper 1/)).toHaveValue(
        'EC5060 — Software Engineering',
      );
      await choose(user, parent!, next!);
      expect(screen.getByLabelText(/^Title of paper — paper 1/)).toHaveValue(
        '',
      );
    }
    const sem6Select = screen.getByRole('combobox', {
      name: 'Select course for paper 1',
    });
    await waitFor(() => expect(sem6Select).toBeEnabled());
    await user.selectOptions(sem6Select, 'EC6010');
    expect(screen.getByLabelText(/^Title of paper — paper 1/)).toHaveValue(
      'EC6010 — Operating Systems',
    );
  });

  it('preserves a valid draft while choices load and after asynchronous choices arrive', async () => {
    const user = userEvent.setup();
    let release: (value: unknown) => void = () => {};
    const gate = new Promise<unknown>((resolve) => {
      release = resolve;
    });
    const client = clientFor({ draft: savedForm(), dropdowns: () => gate });
    mount(client, true);
    await openAcademicFields(user, true);
    const year = screen.getByRole('combobox', { name: /^Academic year/ });
    expect(year).toHaveValue('2024/2025');
    expect(year).toBeDisabled();
    expect(screen.getByLabelText(/^Title of paper — paper 1/)).toHaveValue(
      'Saved paper',
    );
    expect(screen.getByRole('combobox', { name: /^Duration/ })).toHaveValue(
      '3',
    );
    await act(async () => release(academicOptionsFixture));
    await waitFor(() => expect(year).toBeEnabled());
    expect(
      screen.getByRole('combobox', { name: 'Select course for paper 1' }),
    ).toHaveValue('EC5060');
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    await screen.findByText(/Draft saved on the server/);
    expect(vi.mocked(client.post).mock.calls[0]?.[1]).toMatchObject({
      metadata: savedForm().metadata,
      papers: [{ courseCode: 'EC5060', durationHours: 3 }],
    });
  });

  it('keeps unavailable draft values visible and saveable but prevents advancing with them', async () => {
    const user = userEvent.setup();
    const draft = savedForm();
    draft.metadata.courseCode = 'EC9000';
    draft.metadata.courseTitle = 'Saved old title';
    draft.metadata.examType = 'Former examination';
    const client = clientFor({ draft });
    mount(client, true);
    await openAcademicFields(user, true);
    await waitFor(() =>
      expect(
        screen.getByRole('combobox', { name: /^Examination type — paper 1/ }),
      ).toBeEnabled(),
    );
    expect(
      screen.getByRole('combobox', { name: /^Examination type — paper 1/ }),
    ).toHaveValue('Former examination');
    expect(screen.getByLabelText(/^Title of paper — paper 1/)).toHaveValue(
      'Saved paper',
    );
    await user.click(screen.getByRole('button', { name: 'Continue →' }));
    expect(
      screen.getByRole('link', {
        name: 'Choose an examination type from the current academic choices.',
      }),
    ).toBeVisible();
    expect(
      screen.getByRole('link', {
        name: 'Choose a course available for your department and semester.',
      }),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    await screen.findByText(/Draft saved on the server/);
    expect(vi.mocked(client.post).mock.calls[0]?.[1]).toMatchObject({
      metadata: draft.metadata,
    });
  });

  it.each([
    new ApiError('network'),
    new ApiError('not-found', 404),
    new ApiError('forbidden', 403),
  ])(
    'shows API failure %s and retry, and handles empty courses without a local fallback',
    async (failure) => {
      const user = userEvent.setup();
      let fail = true;
      const client = clientFor({
        dropdowns: () => {
          if (fail) throw failure;
          return { ...academicOptionsFixture, courseModules: [] };
        },
      });
      mount(client);
      await openAcademicFields(user);
      expect(
        screen.getByRole('combobox', { name: /^Academic year/ }),
      ).toBeDisabled();
      fail = false;
      await user.click(
        await screen.findByRole('button', { name: 'Retry academic choices' }),
      );
      await choose(user, 'Semester — paper 1', 'Semester 5');
      await waitFor(() =>
        expect(
          screen.getByRole('combobox', { name: /^Semester — paper 1/ }),
        ).toBeEnabled(),
      );
      expect(
        screen.getByRole('combobox', { name: 'Select course for paper 1' }),
      ).toBeDisabled();
      expect(
        screen.getAllByText(
          'No courses are available for your department and semester.',
        ).length,
      ).toBeGreaterThanOrEqual(1);
      expect(
        screen.queryByRole('option', { name: /EC5060/ }),
      ).not.toBeInTheDocument();
    },
  );

  it('does not offer the backend legacy fallback as verified course choices', async () => {
    const user = userEvent.setup();
    mount(
      clientFor({
        dropdowns: () => ({
          ...academicOptionsFixture,
          courseModules: [
            {
              code: 'EC5060',
              title: 'Unfiltered course',
              departmentCode: 'ENG',
              level: 5,
            },
          ],
        }),
      }),
    );
    await openAcademicFields(user);
    await choose(user, 'Semester — paper 1', 'Semester 5');
    await screen.findByRole('button', { name: 'Retry course choices' });
    expect(
      screen.getByRole('combobox', { name: 'Select course for paper 1' }),
    ).toBeDisabled();
    expect(
      screen.queryByRole('option', { name: /EC5060/ }),
    ).not.toBeInTheDocument();
  });

  it('clears the selected course and requests fresh choices when the verified department changes', async () => {
    const user = userEvent.setup();
    const view = mount(clientFor());
    await openAcademicFields(user);
    await choose(user, 'Semester — paper 1', 'Semester 5');
    const courseSelect = screen.getByRole('combobox', {
      name: 'Select course for paper 1',
    });
    await waitFor(() => expect(courseSelect).toBeEnabled());
    await user.selectOptions(courseSelect, 'EC5060');
    expect(screen.getByLabelText(/^Title of paper — paper 1/)).toHaveValue(
      'EC5060 — Software Engineering',
    );
    const nextClient = clientFor({
      staff: {
        ...profile,
        departmentId: 'next-department',
        departmentCode: 'CIV',
      },
      dropdowns: () => ({
        ...academicOptionsFixture,
        userDepartmentCode: 'CIV',
        courseModules: [
          {
            code: 'CE5010',
            title: 'Civil Engineering Course',
            semester: 5,
            departmentCode: 'CIV',
          },
        ],
      }),
    });
    view.rerender(page(nextClient));
    await within(courseSelect).findByRole('option', {
      name: 'CE5010 — Civil Engineering Course',
    });
    expect(screen.getByLabelText(/^Title of paper — paper 1/)).toHaveValue('');
    expect(
      screen.getByRole('combobox', { name: 'Select course for paper 1' }),
    ).toHaveValue('');
    expect(nextClient.get).toHaveBeenCalledWith(
      '/requests/paper-marking/options/form-dropdowns',
      expect.any(Function),
      expect.any(AbortSignal),
      { departmentId: 'next-department' },
    );
  });

  it('reports a malformed response and keeps unavailable controls disabled without defaults', async () => {
    const user = userEvent.setup();
    const client = clientFor({
      dropdowns: () => ({
        ...academicOptionsFixture,
        academicYears: 'invalid response',
      }),
    });
    mount(client);
    await openAcademicFields(user);
    await screen.findByRole('button', { name: 'Retry academic choices' });
    expect(
      screen.getByRole('combobox', { name: /^Academic year/ }),
    ).toBeDisabled();
    expect(
      screen.queryByRole('option', { name: '2024/2025' }),
    ).not.toBeInTheDocument();
    expect(client.post).not.toHaveBeenCalled();
  });
});
