import { describe, expect, it } from 'vitest';
import { createForm, createPaper } from './model';
import {
  caLimitViolations,
  isMoney,
  isQuantity,
  MAX_CA_PER_MODULE,
  MAX_FILE_BYTES,
  validateFile,
  validateReview,
  validateStep,
} from './validation';
import {
  estimatePaper,
  estimateTotal,
  formatEstimate,
  verifiedRatesFromCircular,
} from './estimates';
import type { VerifiedRates } from './estimates';

describe('claim validation and estimates', () => {
  it.each([MAX_FILE_BYTES - 1, MAX_FILE_BYTES])(
    'accepts PDF size %s within the local boundary',
    (size) => {
      expect(
        validateFile(
          new File([new Uint8Array(size)], 'boundary.pdf', {
            type: 'application/pdf',
          }),
        ),
      ).toBeUndefined();
    },
  );
  it.each([
    ['image/png', 'image.PNG'],
    ['image/jpeg', 'image.jpg'],
    ['image/jpeg', 'image.jpeg'],
  ] as const)('accepts supported %s file %s', (type, name) => {
    expect(validateFile(new File(['content'], name, { type }))).toBeUndefined();
  });
  it('requires staff identity without prefilled or fabricated values', () => {
    const form = createForm();
    expect(Object.values(form.personal).every((value) => value === '')).toBe(
      true,
    );
    expect(validateStep(form, 0).map((error) => error.field)).toEqual([
      'fullName',
      'designation',
      'department',
      'staffId',
    ]);
    expect(
      validateStep(form, 0).some((error) => error.field === 'referenceTitle'),
    ).toBe(false);
  });
  it.each(['', '-1', 'Infinity', 'NaN', '1e3', ' ', '9007199254740992'])(
    'rejects invalid quantities: %s',
    (value) => expect(isQuantity(value)).toBe(false),
  );
  it('distinguishes integer counts and fractional hours', () => {
    expect(isQuantity('1.5')).toBe(true);
    expect(isQuantity('1.5', true)).toBe(false);
    expect(isQuantity('0', true)).toBe(true);
  });
  it.each([NaN, Infinity, -1, 1.001, Number.MAX_SAFE_INTEGER])(
    'rejects invalid money: %s',
    (value) => expect(isMoney(value)).toBe(false),
  );
  it('requires academic fields, paper title, examination type, duration and a positive quantity', () => {
    const form = createForm();
    const errors = validateStep(form, 1);
    expect(errors).toHaveLength(7);
    expect(errors.map((error) => error.field)).toEqual(
      expect.arrayContaining([
        'academicYear',
        'degreeProgramme',
        'paper-1-semester',
        'paper-1-title',
        'paper-1-examType',
      ]),
    );
    form.papers[0]!.assessmentQuantity = '1.5';
    expect(
      validateStep(form, 1).some((error) =>
        error.field.endsWith('assessmentQuantity'),
      ),
    ).toBe(true);
    form.papers[0]!.assessmentUnit = 'hours';
    expect(
      validateStep(form, 1).some((error) =>
        error.field.endsWith('assessmentQuantity'),
      ),
    ).toBe(false);
    form.papers = [];
    expect(
      validateStep(form, 1).some((error) => error.field === 'paper-table'),
    ).toBe(true);
  });
  it('does not invent rates or translation/candidate calculation rules', () => {
    const paper = createPaper('one');
    paper.settingCount = '1';
    expect(estimatePaper(paper)).toBeNull();
    // Test-only fixture; these values are not production policy or runtime data.
    const rates: VerifiedRates = {
      circularReference: 'test-only',
      setting: 10,
      moderation: 5,
      translation: 4,
      marking: 2,
      secondMarking: 1,
      assessmentPerHour: 3,
      assessmentPerCandidate: 6,
    };
    expect(estimatePaper(paper, rates)).toBe(10);
    paper.durationHours = '9';
    expect(estimatePaper(paper, rates)).toBe(10);
    paper.translationCount = '1';
    expect(estimatePaper(paper, rates)).toBe(14);
    paper.assessmentQuantity = '2';
    expect(estimatePaper(paper, rates)).toBe(26);
    paper.assessmentUnit = 'hours';
    expect(estimatePaper(paper, rates)).toBe(20);
    expect(estimateTotal([paper, createPaper('two')])).toBeNull();
    expect(estimatePaper(paper, { ...rates, marking: NaN })).toBeNull();
    expect(formatEstimate(null)).toBe('Unavailable');
    const fractional = createPaper('fractional');
    fractional.assessmentUnit = 'hours';
    fractional.assessmentQuantity = '0.00001';
    const fractionalSecond = { ...fractional, id: 'fractional-2' };
    const hourlyRates = { ...rates, assessmentPerHour: 500 };
    expect(estimatePaper(fractional, hourlyRates)).toBe(0.01);
    expect(estimatePaper(fractionalSecond, hourlyRates)).toBe(0.01);
    // Backend aggregates quantity first, then rounds the assessment line once.
    expect(estimateTotal([fractional, fractionalSecond], hourlyRates)).toBe(
      0.01,
    );
  });
  it('accepts estimates only when every backend rate key has its verified unit', () => {
    const rates = verifiedRatesFromCircular({
      circularReference: 'fixture-circular',
      rates: {
        PAPER_SETTING: { label: 'Setting', unit: 'per paper', rate: 3500 },
        PAPER_MODERATION: {
          label: 'Moderation',
          unit: 'per paper',
          rate: 2000,
        },
        PAPER_TRANSLATION: {
          label: 'Translation',
          unit: 'per paper',
          rate: 1500,
        },
        SCRIPT_MARKING: { label: 'Marking', unit: 'per script', rate: 120 },
        SECOND_MARKING: {
          label: 'Second marking',
          unit: 'per script',
          rate: 60,
        },
        PRACTICAL_ASSESSMENT: {
          label: 'Practical',
          unit: 'per hour',
          rate: 500,
        },
        CANDIDATE_ASSESSMENT: {
          label: 'Candidates',
          unit: 'per candidate',
          rate: 120,
        },
      },
    });
    expect(rates).toMatchObject({
      setting: 3500,
      translation: 1500,
      assessmentPerCandidate: 120,
    });
    expect(
      verifiedRatesFromCircular({
        circularReference: 'fixture-circular',
        rates: {
          ...{
            PAPER_SETTING: {
              label: 'Setting',
              unit: 'per candidate',
              rate: 3500,
            },
          },
        },
      }),
    ).toBeUndefined();
  });
  it('accepts the real backend getApprovedRates() circular payload', () => {
    const rates = verifiedRatesFromCircular({
      circularReference: 'UGC Commission Circulars No. 981, 681, 636',
      rates: {
        PAPER_SETTING: {
          label: 'Setting of Question Papers (UGC 981 - 3 Hr Paper)',
          unit: 'per paper',
          rate: 1200,
        },
        PAPER_MODERATION: {
          label: 'Moderation of Question Papers (UGC 981)',
          unit: 'per paper',
          rate: 1200,
        },
        PAPER_TRANSLATION: {
          label: 'Translation of Question Papers (N/A for Engineering)',
          unit: 'per paper',
          rate: 0,
        },
        SCRIPT_MARKING: {
          label: 'Marking of Degree Answer Scripts (UGC 981)',
          unit: 'per script',
          rate: 100,
        },
        PRACTICAL_ASSESSMENT: {
          label: 'Practical / Laboratory Examination Assessment (UGC 981)',
          unit: 'per script / candidate',
          rate: 100,
        },
        SECOND_MARKING: {
          label: 'Second Marking / Verification of Answer Scripts (UGC 981)',
          unit: 'per script',
          rate: 100,
        },
      },
    });
    expect(rates).toEqual({
      circularReference: 'UGC Commission Circulars No. 981, 681, 636',
      setting: 1200,
      moderation: 1200,
      translation: 0,
      marking: 100,
      secondMarking: 100,
      assessmentPerHour: 100,
      assessmentPerCandidate: 100,
    });
  });
  it('validates file types, matching extensions, nonempty content and local size limits', () => {
    expect(
      validateFile(
        new File(['pdf'], 'letter.pdf', { type: 'application/pdf' }),
      ),
    ).toBeUndefined();
    expect(
      validateFile(new File(['x'], 'x.exe', { type: 'application/pdf' })),
    ).toMatch(/extension/);
    expect(
      validateFile(new File(['x'], 'x.svg', { type: 'image/svg+xml' })),
    ).toMatch(/PDF/);
    expect(
      validateFile(new File([], 'empty.pdf', { type: 'application/pdf' })),
    ).toMatch(/Empty/);
    expect(
      validateFile(
        new File([new Uint8Array(MAX_FILE_BYTES + 1)], 'large.pdf', {
          type: 'application/pdf',
        }),
      ),
    ).toMatch(/10 MiB/);
  });
  it('allows optional supporting documents while requiring declaration for review', () => {
    expect(validateStep(createForm(), 2)).toEqual([]);
    expect(
      validateReview(createForm()).some(
        (error) => error.field === 'declaration',
      ),
    ).toBe(true);
    expect(
      validateReview(createForm()).some((error) => error.field === 'documents'),
    ).toBe(false);
  });
  it('enforces a maximum of 4 Continuous Assessments (CA) per module while allowing other exam types and other modules', () => {
    const makeRow = (
      id: string,
      courseCode: string,
      examType: string,
      courseTitle = 'Software Engineering',
    ) => ({
      ...createPaper(id),
      semester: 'Semester 5',
      courseCode,
      courseTitle,
      title: `${courseCode} — ${courseTitle}`,
      examType,
      durationHours: '2',
      scriptCount: '60',
    });

    const form = createForm();
    form.academic.academicYear = '2024/2025';
    form.academic.degreeProgramme = 'BSc';
    // 4 CAs + 1 End Semester for EC5060, plus 4 CAs for EC5070 -> valid
    form.papers = [
      makeRow('p1', 'EC5060', 'Continuous Assessment (CA)'),
      makeRow('p2', 'EC5060', 'Continuous Assessment (CA)'),
      makeRow('p3', 'EC5060', 'Continuous Assessment (CA)'),
      makeRow('p4', 'EC5060', 'Continuous Assessment (CA)'),
      makeRow('p5', 'EC5060', 'End Semester Examination'),
      makeRow(
        'p6',
        'EC5070',
        'Continuous Assessment (CA)',
        'Computer Networks',
      ),
      makeRow(
        'p7',
        'EC5070',
        'Continuous Assessment (CA)',
        'Computer Networks',
      ),
      makeRow(
        'p8',
        'EC5070',
        'Continuous Assessment (CA)',
        'Computer Networks',
      ),
      makeRow(
        'p9',
        'EC5070',
        'Continuous Assessment (CA)',
        'Computer Networks',
      ),
    ];
    expect(caLimitViolations(form.papers)).toEqual([]);
    expect(validateStep(form, 1)).toEqual([]);

    // Adding a 5th CA for EC5060 triggers a violation & step validation error
    form.papers.push(makeRow('p10', 'EC5060', 'Continuous Assessment (CA)'));
    const violations = caLimitViolations(form.papers);
    expect(violations).toHaveLength(1);
    expect(violations[0]?.moduleKey).toBe('EC5060');
    expect(violations[0]?.rows).toHaveLength(MAX_CA_PER_MODULE + 1);
    const errors = validateStep(form, 1);
    expect(errors).toEqual([
      expect.objectContaining({
        field: 'p10-examType',
        step: 1,
        message: expect.stringContaining('maximum 4 Continuous Assessments'),
      }),
    ]);
  });
  it('accepts a shared paper setting allocation as a positive claim and validates per-type limits', () => {
    const form = createForm();
    form.academic.academicYear = '2024/2025';
    form.academic.degreeProgramme = 'BSc';
    form.papers[0] = {
      ...createPaper('p1'),
      semester: 'Semester 5',
      courseCode: 'EC5060',
      courseTitle: 'Software Engineering',
      title: 'EC5060 — Software Engineering',
      examType: 'End Semester Examination',
      paperType: 'COMBINED',
      essayQuestionCount: '4',
      mcqQuestionCount: '20',
      durationHours: '3',
      settingShare: {
        isShared: true,
        totalQuestions: 24,
        questionsClaimed: '12',
        essayQuestionsClaimed: '2',
        mcqQuestionsClaimed: '10',
      },
    };
    expect(validateStep(form, 1)).toEqual([]);

    form.papers[0]!.settingShare!.essayQuestionsClaimed = '5';
    expect(validateStep(form, 1)).toEqual([
      expect.objectContaining({
        field: 'p1-settingShare-essay',
        step: 1,
      }),
    ]);
  });
});
