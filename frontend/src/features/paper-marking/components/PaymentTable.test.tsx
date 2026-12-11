import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { createPaper, type PaperRow, type PaperShare } from '../model';
import { PaymentTable } from './PaymentTable';

function makeCaRow(id: string, scriptCount: string): PaperRow {
  return {
    ...createPaper(id),
    semester: 'Semester 5',
    courseCode: 'EC5060',
    courseTitle: 'Software Engineering',
    title: 'EC5060 — Software Engineering',
    examType: 'Continuous Assessment (CA)',
    durationHours: '2',
    scriptCount,
  };
}

function Harness({ initial }: { initial: PaperRow[] }) {
  const [papers, setPapers] = useState(initial);
  return (
    <PaymentTable
      papers={papers}
      errors={[]}
      semesters={['Semester 5']}
      semestersReady
      examTypes={['End Semester Examination', 'Continuous Assessment (CA)']}
      examTypesReady
      durations={[{ label: '2 Hours', hours: 2, rate: 800 }]}
      durationsReady
      onChange={(id, key, value) =>
        setPapers((rows) =>
          rows.map((row) => (row.id === id ? { ...row, [key]: value } : row)),
        )
      }
      onShareChange={(
        id: string,
        key: 'settingShare' | 'markingShare',
        value: PaperShare | undefined,
      ) =>
        setPapers((rows) =>
          rows.map((row) =>
            row.id === id
              ? {
                  ...row,
                  [key]: value,
                  ...(key === 'settingShare' && value
                    ? { settingCount: '0' }
                    : {}),
                }
              : row,
          ),
        )
      }
      onAdd={() =>
        setPapers((rows) => [
          ...rows,
          makeCaRow(`paper-${rows.length + 1}`, '50'),
        ])
      }
      onRemove={(id) =>
        setPapers((rows) => rows.filter((row) => row.id !== id))
      }
    />
  );
}

describe('PaymentTable CA limit and multi-lecturer question sharing', () => {
  it('warns when more than 4 CAs are entered for one module and lets the lecturer remove any CA row', async () => {
    const user = userEvent.setup();
    render(
      <Harness
        initial={[
          makeCaRow('paper-1', '40'),
          makeCaRow('paper-2', '45'),
          makeCaRow('paper-3', '50'),
          makeCaRow('paper-4', '55'),
          makeCaRow('paper-5', '60'),
        ]}
      />,
    );

    expect(
      screen.getByText(
        'Maximum 4 Continuous Assessments (CA) per module exceeded',
      ),
    ).toBeVisible();
    expect(
      screen.getByText(
        /EC5060 — Software Engineering: 5 Continuous Assessments/,
      ),
    ).toBeVisible();
    expect(
      screen.getByText('CA 5 of 5 — exceeds max 4 per module'),
    ).toBeVisible();

    // Lecturer removes Paper 3 directly from the warning panel
    await user.click(
      screen.getByRole('button', {
        name: 'Remove CA paper 3 for EC5060 — Software Engineering',
      }),
    );

    expect(
      screen.queryByText(
        'Maximum 4 Continuous Assessments (CA) per module exceeded',
      ),
    ).not.toBeInTheDocument();
    expect(screen.getByText('CA 4 of 4 (module limit reached)')).toBeVisible();
    // Paper 3 (50 scripts) was removed while the remaining 4 rows stay
    expect(screen.getAllByLabelText(/^Examination type — paper/)).toHaveLength(
      4,
    );
  });

  it('lets the first lecturer specify Essay and MCQ questions done by themselves on a shared Combined paper', async () => {
    const user = userEvent.setup();
    const combinedRow: PaperRow = {
      ...createPaper('paper-1'),
      semester: 'Semester 5',
      courseCode: 'EC5060',
      courseTitle: 'Software Engineering',
      title: 'EC5060 — Software Engineering',
      examType: 'End Semester Examination',
      paperType: 'COMBINED',
      essayQuestionCount: '4',
      mcqQuestionCount: '20',
      durationHours: '3',
    };
    render(<Harness initial={[combinedRow]} />);

    expect(
      screen.getByText('Total in paper: 24 questions (4 Essay + 20 MCQ)'),
    ).toBeVisible();

    const sharedCheckbox = screen.getByLabelText(
      'Shared with other lecturers?',
    );
    expect(sharedCheckbox).toBeEnabled();
    await user.click(sharedCheckbox);

    fireEvent.change(
      screen.getByLabelText('Essay questions done by you — paper 1'),
      { target: { value: '2' } },
    );
    fireEvent.change(
      screen.getByLabelText('MCQ questions done by you — paper 1'),
      { target: { value: '10' } },
    );

    expect(
      screen.getByText('Your share: 12 of 24 questions (50%)'),
    ).toBeVisible();

    // Syncing to script marking sets marking share too
    await user.click(
      screen.getByLabelText('Apply same share to script marking'),
    );
    expect(screen.getByLabelText('Share script marking')).toBeChecked();
  });
});
