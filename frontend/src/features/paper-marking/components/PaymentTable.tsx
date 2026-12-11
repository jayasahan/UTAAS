import { useRef, useState } from 'react';
import { Button } from '../../../components/common/Button';
import { Alert } from '../../../components/common/Feedback';
import {
  Checkbox,
  FormField,
  Input,
  Select,
} from '../../../components/common/FormControls';
import { Table, TableCell, TableHead } from '../../../components/common/Table';
import {
  effectiveMarkingRates,
  estimatePaperBreakdown,
  estimateTotal,
  formatEstimate,
} from '../estimates';
import type { VerifiedRates } from '../estimates';
import type {
  EditablePaperField,
  FieldError,
  PaperRow,
  PaperShare,
} from '../model';
import {
  groupContinuousAssessmentsByModule,
  MAX_CA_PER_MODULE,
  quantityLabels,
} from '../validation';
import { OptionSelect } from '../../../components/common/OptionSelect';
import type {
  CourseModuleOption,
  PaperDurationOption,
  PaperTypeOption,
  QuantityPresets,
} from '../academicOptions';
import {
  coursesForSemester,
  DEFAULT_PAPER_TYPES,
  DEFAULT_QUANTITY_PRESETS,
} from '../academicOptions';
import { enteredTotalQuestions, formatPaperCourseLabel } from '../model';
import type { PaperStructureResponse } from '../structure/contracts';
import {
  rowCourseCode,
  rowStructureLookup,
  settingAvailability,
} from '../structure/quotas';

export function QuantitySelector({
  id,
  label,
  value,
  options,
  onChange,
  error,
  disabled,
  hint,
  required,
  className = '',
}: {
  id: string;
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
  error?: string | undefined;
  disabled?: boolean | undefined;
  hint?: string | undefined;
  required?: boolean | undefined;
  className?: string | undefined;
}) {
  return (
    <FormField
      id={id}
      label={label}
      hint={hint}
      error={error}
      required={required}
    >
      <div className="relative inline-flex items-center w-full">
        <input
          id={id}
          type="text"
          inputMode="numeric"
          value={value}
          disabled={disabled}
          required={required}
          maxLength={16}
          aria-invalid={error ? true : undefined}
          className={`field-control pr-8 ${className}`}
          onChange={(event) => onChange(event.target.value)}
        />
        <select
          id={`${id}-dropdown`}
          aria-label="Select preset"
          tabIndex={-1}
          value={options.includes(value) ? value : ''}
          disabled={disabled}
          className="absolute right-1 w-6 h-7 text-xs bg-transparent border-none text-slate-500 hover:text-slate-800 cursor-pointer focus:outline-none"
          onChange={(event) => {
            if (event.target.value !== '') {
              onChange(event.target.value);
            }
          }}
        >
          <option value="" disabled hidden>
            ▼
          </option>
          {options.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>
      </div>
    </FormField>
  );
}

export function PaymentTable({
  papers,
  rates,
  errors,
  onChange,
  onSelectCourse,
  onAdd,
  onRemove,
  semesters = [],
  semestersReady = false,
  examTypes = [],
  examTypesReady = false,
  allCourses,
  courses = [],
  courseMessage = '',
  coursesLoading = false,
  coursesUnverified = false,
  durations,
  durationsReady,
  settingUnavailable = false,
  totalQuestions,
  structureByCourse,
  examinerId,
  fallbackCourseCode = '',
  fallbackSemester = '',
  fallbackExamType = '',
  onShareChange = () => {},
  quantityPresets,
  paperTypes,
  structureExists = false,
  registeredPaperType,
}: {
  papers: PaperRow[];
  rates?: VerifiedRates;
  errors: FieldError[];
  onChange: (id: string, key: EditablePaperField, value: string) => void;
  onSelectCourse?: (
    id: string,
    courseCode: string,
    courseTitle: string,
  ) => void;
  onAdd: () => void;
  onRemove: (id: string) => void;
  semesters?: readonly string[];
  semestersReady?: boolean;
  examTypes?: readonly string[];
  examTypesReady?: boolean;
  allCourses?: readonly CourseModuleOption[];
  courses?: readonly CourseModuleOption[];
  courseMessage?: string;
  coursesLoading?: boolean;
  coursesUnverified?: boolean;
  durations: readonly PaperDurationOption[];
  durationsReady: boolean;
  settingUnavailable?: boolean;
  totalQuestions?: number | undefined;
  structureByCourse?: Readonly<Record<string, PaperStructureResponse | null>>;
  examinerId?: string | undefined;
  fallbackCourseCode?: string;
  fallbackSemester?: string;
  fallbackExamType?: string;
  onShareChange?: (
    id: string,
    key: 'settingShare' | 'markingShare',
    value: PaperShare | undefined,
  ) => void;
  quantityPresets?: QuantityPresets | undefined;
  paperTypes?: readonly PaperTypeOption[] | undefined;
  structureExists?: boolean | undefined;
  registeredPaperType?: 'ESSAY' | 'MCQ' | 'COMBINED' | undefined;
}) {
  const tableScrollRef = useRef<HTMLDivElement | null>(null);
  const [focusedTitleRowId, setFocusedTitleRowId] = useState<string | null>(
    null,
  );
  function rowStructureContext(row: PaperRow) {
    const enteredTotal = enteredTotalQuestions(row);
    const enteredTotalOpt = enteredTotal > 0 ? enteredTotal : undefined;
    if (!structureByCourse) {
      return {
        rowTotalQuestions: totalQuestions ?? enteredTotalOpt,
        rowRegisteredTotal: totalQuestions,
        rowRegisteredMcqQuestions: undefined as number | undefined,
        rowRemainingQuestions: undefined as number | undefined,
        rowSettingUnavailable: settingUnavailable,
        rowStructureExists: structureExists,
        rowRegisteredPaperType: registeredPaperType,
      };
    }
    const structure = rowStructureLookup(
      structureByCourse,
      row,
      fallbackCourseCode,
      fallbackSemester,
      fallbackExamType,
    );
    const rowStructureExists = Boolean(structure?.exists);
    const rowRegisteredPaperType = structure?.exists
      ? (structure.paperStructure.paperType as 'ESSAY' | 'MCQ' | 'COMBINED')
      : undefined;
    const rowRegisteredTotal = structure?.exists
      ? structure.paperStructure.totalQuestions
      : undefined;
    const rowRegisteredMcqQuestions = structure?.exists
      ? structure.paperStructure.totalMcqQuestions
      : undefined;
    const availability = settingAvailability(structure, examinerId);
    const rowSettingUnavailable = availability?.wholePaperAvailable === false;
    return {
      rowTotalQuestions: rowRegisteredTotal ?? enteredTotalOpt,
      rowRegisteredTotal,
      rowRegisteredMcqQuestions,
      rowRemainingQuestions: availability?.remaining,
      rowSettingUnavailable,
      rowStructureExists,
      rowRegisteredPaperType,
    };
  }

  function shareControls(
    row: PaperRow,
    key: 'settingShare' | 'markingShare',
    rowTotalQuestions: number | undefined,
  ) {
    const share = row[key];
    const label =
      key === 'settingShare' ? 'Share paper setting' : 'Share script marking';
    const fieldId = `${row.id}-${key}`;
    return (
      <div className="mt-2 min-w-48 space-y-2">
        <Checkbox
          id={fieldId}
          label={label}
          checked={Boolean(share?.isShared)}
          disabled={!rowTotalQuestions}
          hint={
            rowTotalQuestions
              ? 'Enter the number of questions you are responsible for. The server checks the shared allocation.'
              : 'Enter total questions in Paper type & questions (or select a registered paper) before entering a shared allocation.'
          }
          onChange={(event) =>
            onShareChange(
              row.id,
              key,
              event.target.checked && rowTotalQuestions
                ? {
                    isShared: true,
                    totalQuestions: rowTotalQuestions,
                    questionsClaimed: '0',
                  }
                : undefined,
            )
          }
        />
        {share?.isShared && (
          <Input
            id={`${fieldId}-questions`}
            label={`${key === 'settingShare' ? 'Questions you will set' : 'Questions you will mark'} — paper`}
            type="number"
            min={0}
            max={rowTotalQuestions}
            step={1}
            inputMode="numeric"
            value={share.questionsClaimed}
            hint={`Paper total: ${rowTotalQuestions} questions.`}
            {...(errors.find((error) => error.field === `${fieldId}-questions`)
              ? {
                  error: errors.find(
                    (error) => error.field === `${fieldId}-questions`,
                  )!.message,
                }
              : {})}
            onChange={(event) =>
              onShareChange(row.id, key, {
                ...share,
                totalQuestions: rowTotalQuestions!,
                questionsClaimed: event.target.value,
              })
            }
          />
        )}
      </div>
    );
  }
  const presets = quantityPresets ?? DEFAULT_QUANTITY_PRESETS;
  const caGroups = groupContinuousAssessmentsByModule(
    papers,
    fallbackCourseCode,
  );
  const caViolations = caGroups.filter(
    (group) => group.rows.length > MAX_CA_PER_MODULE,
  );
  const caRowInfo = new Map<
    string,
    { position: number; total: number; exceeded: boolean }
  >();
  for (const group of caGroups) {
    const total = group.rows.length;
    const exceeded = total > MAX_CA_PER_MODULE;
    group.rows.forEach(({ row }, idx) => {
      caRowInfo.set(row.id, { position: idx + 1, total, exceeded });
    });
  }

  function paperSemesterField(row: PaperRow, index: number) {
    const id = `${row.id}-semester`;
    const error = errors.find((item) => item.field === id)?.message;
    const entries = semesters.map((entry) => ({
      value: entry,
      label: entry.replace(/^Semester\s+/i, ''),
    }));
    const preservedUnavailableSemester =
      !coursesLoading &&
      Boolean(row.semester) &&
      semestersReady &&
      !semesters.includes(row.semester);
    return (
      <OptionSelect
        id={id}
        label={`Semester — paper ${index + 1}`}
        value={row.semester}
        options={entries}
        placeholder={
          coursesLoading
            ? 'Loading…'
            : !semestersReady
              ? 'Load…'
              : entries.length === 0
                ? 'None'
                : 'Sem'
        }
        disabled={!semestersReady || entries.length === 0}
        required
        className="w-20 min-w-0"
        {...(error ? { error } : {})}
        {...(preservedUnavailableSemester
          ? {
              hint: 'Your current value is preserved. Choose an available value before continuing.',
            }
          : {})}
        onChange={(event) => onChange(row.id, 'semester', event.target.value)}
      />
    );
  }

  function paperExamTypeField(row: PaperRow, index: number) {
    const id = `${row.id}-examType`;
    const error = errors.find((item) => item.field === id)?.message;
    const entries = examTypes.map((entry) => ({ value: entry, label: entry }));
    const preservedUnavailableExamType =
      !coursesLoading &&
      Boolean(row.examType) &&
      examTypesReady &&
      !examTypes.includes(row.examType);
    const caInfo = caRowInfo.get(row.id);
    return (
      <div className="space-y-1">
        <OptionSelect
          id={id}
          label={`Examination type — paper ${index + 1}`}
          value={row.examType}
          options={entries}
          placeholder={
            coursesLoading
              ? 'Loading choices…'
              : !examTypesReady
                ? 'Load academic choices'
                : entries.length === 0
                  ? 'No choices available'
                  : 'Select examination type'
          }
          disabled={!examTypesReady || entries.length === 0}
          required
          className="min-w-52"
          {...(error ? { error } : {})}
          {...(preservedUnavailableExamType
            ? {
                hint: 'Your current value is preserved. Choose an available value before continuing.',
              }
            : {})}
          onChange={(event) => onChange(row.id, 'examType', event.target.value)}
        />
        {caInfo?.exceeded && (
          <p className="text-xs font-semibold text-warning">
            CA {caInfo.position} of {caInfo.total} — exceeds max{' '}
            {MAX_CA_PER_MODULE} per module
          </p>
        )}
        {caInfo && !caInfo.exceeded && caInfo.total === MAX_CA_PER_MODULE && (
          <p className="text-xs text-muted">
            CA {caInfo.position} of {MAX_CA_PER_MODULE} (module limit reached)
          </p>
        )}
      </div>
    );
  }

  function paperTitleField(row: PaperRow, index: number) {
    const id = `${row.id}-title`;
    const error = errors.find((item) => item.field === id);
    const { courses: rowCourses, courseMessage: rowCourseMessage } =
      allCourses !== undefined
        ? coursesForSemester(allCourses, row.semester, {
            status: coursesLoading
              ? 'loading'
              : semestersReady
                ? 'ready'
                : 'unavailable',
            coursesUnverified,
            fallbackCourseMessage: courseMessage,
          })
        : { courses, courseMessage };
    const matchedCode = rowCourseCode(row);
    const matchedCourse = matchedCode
      ? rowCourses.find(
          (course) => course.code.toUpperCase() === matchedCode.toUpperCase(),
        )
      : undefined;
    const preservedUnavailableCourse =
      !coursesLoading &&
      Boolean(matchedCode) &&
      !rowCourseMessage &&
      rowCourses.length > 0 &&
      !matchedCourse;
    const hint = rowCourseMessage
      ? rowCourseMessage
      : preservedUnavailableCourse
        ? 'Your current course is preserved. Choose an available course before continuing.'
        : undefined;
    return (
      <FormField
        id={id}
        label={`Title of paper — paper ${index + 1}`}
        hint={hint}
        error={error?.message}
        required
      >
        <div className="relative flex items-center w-36 min-w-0">
          <input
            id={id}
            type="text"
            value={
              matchedCourse &&
              row.title ===
                formatPaperCourseLabel(
                  matchedCourse.code,
                  matchedCourse.title,
                ) &&
              focusedTitleRowId !== row.id
                ? matchedCourse.code
                : row.title
            }
            title={row.title || undefined}
            required
            maxLength={200}
            placeholder={
              coursesLoading
                ? 'Loading…'
                : rowCourses.length > 0
                  ? 'Module code / title'
                  : 'Paper title'
            }
            aria-invalid={error ? true : undefined}
            className="field-control pr-8 w-full"
            onFocus={() => setFocusedTitleRowId(row.id)}
            onBlur={() =>
              setFocusedTitleRowId((prev) => (prev === row.id ? null : prev))
            }
            onChange={(event) => onChange(row.id, 'title', event.target.value)}
          />
          <select
            id={`${id}-course-dropdown`}
            aria-label={`Select course for paper ${index + 1}`}
            tabIndex={-1}
            disabled={coursesLoading || rowCourses.length === 0}
            value={matchedCourse?.code ?? ''}
            className="absolute right-1 w-6 h-7 text-xs bg-transparent border-none text-slate-500 hover:text-slate-800 cursor-pointer focus:outline-none disabled:cursor-not-allowed disabled:opacity-40"
            onChange={(event) => {
              const code = event.target.value;
              const selected = rowCourses.find(
                (course) => course.code === code,
              );
              if (!selected) return;
              if (onSelectCourse) {
                onSelectCourse(row.id, selected.code, selected.title);
              } else {
                onChange(
                  row.id,
                  'title',
                  formatPaperCourseLabel(selected.code, selected.title),
                );
              }
            }}
          >
            <option value="" disabled hidden>
              ▼
            </option>
            {rowCourses.map((course) => (
              <option key={course.code} value={course.code}>
                {formatPaperCourseLabel(course.code, course.title)}
              </option>
            ))}
          </select>
        </div>
      </FormField>
    );
  }

  function quantityField(
    row: PaperRow,
    index: number,
    key: keyof typeof quantityLabels | 'assessmentQuantity',
    label: string,
    presetList: string[],
    rowSettingUnavailable: boolean,
  ) {
    const id = `${row.id}-${key}`;
    const error = errors.find((item) => item.field === id);
    return (
      <QuantitySelector
        id={id}
        label={`${label} — paper ${index + 1}`}
        value={row[key]}
        options={presetList}
        required
        disabled={
          key === 'settingCount' &&
          rowSettingUnavailable &&
          Number(row.settingCount) === 0
        }
        {...(key === 'settingCount' && rowSettingUnavailable
          ? {
              hint: 'Whole-paper setting is unavailable. Clear it to 0 or enter your question allocation using Share paper setting below.',
            }
          : {})}
        className="min-w-32"
        {...(error ? { error: error.message } : {})}
        onChange={(val) => onChange(row.id, key, val)}
      />
    );
  }
  return (
    <section aria-labelledby="payment-heading" className="space-y-4">
      <h2 id="payment-heading" className="text-2xl font-bold text-brand">
        Paper Setting, Marking & Assessment Particulars
      </h2>
      <p className="text-sm text-muted">
        One row per paper. Scroll the table horizontally to reach all columns.
        Duration describes the paper; assessment hours and candidates are
        distinct units.
      </p>
      <p
        id="rate-limitation"
        className="rounded-control bg-blue-50 p-4 text-sm text-brand"
      >
        {rates
          ? `Estimates use the authenticated backend circular ${rates.circularReference} and its verified per-paper, per-script, per-hour, and per-candidate units. The backend calculates the final amount when the claim is submitted.`
          : 'Estimates are unavailable because a complete, unit-matched circular response is not available. Rates and amounts cannot be entered manually.'}
      </p>
      {caViolations.length > 0 && (
        <Alert
          title={`Maximum ${MAX_CA_PER_MODULE} Continuous Assessments (CA) per module exceeded`}
          tone="warning"
          urgent
        >
          <div className="space-y-3">
            {caViolations.map((violation) => {
              const excess = violation.rows.length - MAX_CA_PER_MODULE;
              return (
                <div
                  key={violation.moduleKey}
                  className="space-y-2 rounded-control border border-amber-300 bg-white/80 p-3 text-ink"
                >
                  <p className="font-semibold text-brand">
                    {violation.moduleLabel}: {violation.rows.length} Continuous
                    Assessments entered (maximum {MAX_CA_PER_MODULE} allowed per
                    module). Remove at least {excess} CA{' '}
                    {excess === 1 ? 'entry' : 'entries'} of your choice below or
                    change the examination type.
                  </p>
                  <ul className="space-y-1.5">
                    {violation.rows.map(({ row, index }) => (
                      <li
                        key={row.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs"
                      >
                        <span className="min-w-0 [overflow-wrap:anywhere]">
                          <span className="font-semibold text-brand">
                            Paper {index + 1}
                          </span>
                          {row.semester ? ` · ${row.semester}` : ''}
                          {row.title ? ` · ${row.title}` : ''}
                          {Number(row.scriptCount) > 0
                            ? ` · ${row.scriptCount} scripts`
                            : ''}
                          {Number(row.settingCount) > 0
                            ? ` · ${row.settingCount} set`
                            : ''}
                        </span>
                        <Button
                          variant="danger"
                          aria-label={`Remove CA paper ${index + 1} for ${violation.moduleLabel}`}
                          onClick={() => onRemove(row.id)}
                        >
                          Remove
                        </Button>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </Alert>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-slate-200 bg-slate-50 px-3 py-2">
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Jump to table section"
        >
          <span className="mr-1 text-xs font-medium text-muted">Jump to:</span>
          {(
            [
              ['start', 'Paper Info'],
              ['setting', 'Setting & Moderation'],
              ['marking', 'Marking Scripts'],
              ['practical', 'Practical / Oral'],
              ['end', 'Totals & Actions'],
            ] as const
          ).map(([sectionKey, label]) => (
            <button
              key={sectionKey}
              type="button"
              onClick={() => {
                const container = tableScrollRef.current;
                if (!container) return;
                const stickyOffset =
                  typeof window !== 'undefined' && window.innerWidth >= 1024
                    ? 288
                    : 0;
                const maxScroll = Math.max(
                  0,
                  container.scrollWidth - container.clientWidth,
                );
                let left = 0;
                if (sectionKey === 'end') {
                  left = maxScroll;
                } else if (sectionKey !== 'start') {
                  const headingMap = {
                    setting: 'Setting / Moderating / Translating',
                    marking: 'Marking scripts',
                    practical: 'Assessing Practical / Clinical / Oral',
                  } as const;
                  const targetTh = Array.from(
                    container.querySelectorAll('thead th[scope="colgroup"]'),
                  ).find((th) =>
                    th.textContent?.includes(headingMap[sectionKey]),
                  ) as HTMLElement | undefined;
                  if (targetTh) {
                    const containerRect = container.getBoundingClientRect();
                    const thRect = targetTh.getBoundingClientRect();
                    const absoluteLeft =
                      container.scrollLeft + (thRect.left - containerRect.left);
                    left = Math.min(
                      maxScroll,
                      Math.max(0, absoluteLeft - stickyOffset),
                    );
                  }
                }
                if (typeof container.scrollTo === 'function') {
                  container.scrollTo({ left, behavior: 'smooth' });
                } else {
                  container.scrollLeft = left;
                }
              }}
              className="rounded-control border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-ink transition hover:border-brand hover:text-brand focus:outline-none focus:ring-2 focus:ring-brand/30"
            >
              {label}
            </button>
          ))}
        </div>
        <span className="text-xs text-muted">
          Tip: Hold Shift + scroll wheel or use top/bottom bars
        </span>
      </div>
      <div id="paper-table" className="paper-payment-table" tabIndex={-1}>
        <Table
          caption="Paper payment details"
          aria-describedby="rate-limitation"
          scrollRef={tableScrollRef}
        >
          <thead>
            <tr>
              <TableHead rowSpan={2}>Semester</TableHead>
              <TableHead rowSpan={2}>Title of paper</TableHead>
              <TableHead rowSpan={2}>Examination type</TableHead>
              <TableHead scope="colgroup" colSpan={6}>
                Setting / Moderating / Translating
              </TableHead>
              <TableHead scope="colgroup" colSpan={4}>
                Marking scripts
              </TableHead>
              <TableHead scope="colgroup" colSpan={4}>
                Assessing Practical / Clinical / Oral
              </TableHead>
              <TableHead rowSpan={2}>Total estimate (LKR)</TableHead>
              <TableHead rowSpan={2}>Actions</TableHead>
            </tr>
            <tr>
              {[
                'Paper type & questions',
                'Duration (hours)',
                'Papers set',
                'Papers moderated',
                'Papers translated',
                'Amount (LKR)',
                'Scripts marked',
                'Second marking',
                'Rate (LKR)',
                'Amount (LKR)',
                'Unit',
                'Quantity',
                'Rate (LKR)',
                'Amount (LKR)',
              ].map((label, index) => (
                <TableHead key={index}>{label}</TableHead>
              ))}
            </tr>
          </thead>
          <tbody>
            {papers.map((row, index) => {
              const {
                rowTotalQuestions,
                rowRegisteredTotal,
                rowRegisteredMcqQuestions,
                rowRemainingQuestions,
                rowSettingUnavailable,
                rowStructureExists,
                rowRegisteredPaperType,
              } = rowStructureContext(row);
              const effectivePaperType =
                rowStructureExists && rowRegisteredPaperType
                  ? rowRegisteredPaperType
                  : row.paperType;
              const rowMcqMax = rowStructureExists
                ? (rowRegisteredMcqQuestions ?? 0)
                : /^\d+$/.test(row.mcqQuestionCount.trim())
                  ? Number(row.mcqQuestionCount.trim())
                  : 0;
              const rowEssayMax = rowStructureExists
                ? effectivePaperType === 'COMBINED'
                  ? Math.max(0, (rowRegisteredTotal ?? 0) - rowMcqMax)
                  : effectivePaperType === 'MCQ'
                    ? 0
                    : (rowRegisteredTotal ?? 0)
                : /^\d+$/.test(row.essayQuestionCount.trim())
                  ? Number(row.essayQuestionCount.trim())
                  : 0;
              const markingSynced = Boolean(
                row.settingShare?.isShared &&
                row.markingShare?.isShared &&
                row.markingShare.questionsClaimed ===
                  row.settingShare.questionsClaimed,
              );
              const updateYourShare = (nextShare: PaperShare) => {
                onShareChange(row.id, 'settingShare', nextShare);
                if (markingSynced) {
                  onShareChange(row.id, 'markingShare', nextShare);
                }
              };
              const rowCaExceeded = caRowInfo.get(row.id)?.exceeded === true;
              return (
                <tr
                  key={row.id}
                  className={
                    rowCaExceeded ? 'bg-amber-50/70' : 'even:bg-slate-50'
                  }
                >
                  <TableCell>{paperSemesterField(row, index)}</TableCell>
                  <TableCell>{paperTitleField(row, index)}</TableCell>
                  <TableCell>{paperExamTypeField(row, index)}</TableCell>
                  <TableCell>
                    <div className="min-w-48 space-y-2">
                      <OptionSelect
                        id={`${row.id}-paperType`}
                        label={`Paper type — paper ${index + 1}`}
                        value={
                          rowStructureExists && rowRegisteredPaperType
                            ? rowRegisteredPaperType
                            : row.paperType
                        }
                        options={(paperTypes ?? DEFAULT_PAPER_TYPES).map(
                          (pt) => ({
                            value: pt.value,
                            label: pt.label,
                          }),
                        )}
                        placeholder="Select paper type"
                        disabled={rowStructureExists}
                        required
                        {...(rowStructureExists
                          ? {
                              hint: 'Paper structure registered by first lecturer.',
                            }
                          : {})}
                        onChange={(event) =>
                          onChange(row.id, 'paperType', event.target.value)
                        }
                      />
                      {!rowStructureExists && (
                        <div className="space-y-2">
                          {(row.paperType === 'ESSAY' ||
                            row.paperType === 'COMBINED') && (
                            <QuantitySelector
                              id={`${row.id}-essayQuestionCount`}
                              label={`Essay questions — paper ${index + 1}`}
                              value={row.essayQuestionCount}
                              options={presets.essayQuestions}
                              className="min-w-28"
                              {...(errors.find(
                                (e) =>
                                  e.field === `${row.id}-essayQuestionCount`,
                              )
                                ? {
                                    error: errors.find(
                                      (e) =>
                                        e.field ===
                                        `${row.id}-essayQuestionCount`,
                                    )!.message,
                                  }
                                : {})}
                              onChange={(val) =>
                                onChange(row.id, 'essayQuestionCount', val)
                              }
                            />
                          )}
                          {(row.paperType === 'MCQ' ||
                            row.paperType === 'COMBINED') && (
                            <QuantitySelector
                              id={`${row.id}-mcqQuestionCount`}
                              label={`MCQ questions — paper ${index + 1}`}
                              value={row.mcqQuestionCount}
                              options={presets.mcqQuestions}
                              className="min-w-28"
                              {...(errors.find(
                                (e) => e.field === `${row.id}-mcqQuestionCount`,
                              )
                                ? {
                                    error: errors.find(
                                      (e) =>
                                        e.field ===
                                        `${row.id}-mcqQuestionCount`,
                                    )!.message,
                                  }
                                : {})}
                              onChange={(val) =>
                                onChange(row.id, 'mcqQuestionCount', val)
                              }
                            />
                          )}
                        </div>
                      )}
                      {rowTotalQuestions !== undefined &&
                        rowTotalQuestions > 0 && (
                          <p className="rounded bg-slate-100 px-2 py-1 text-xs font-medium text-brand">
                            {rowStructureExists
                              ? 'Registered total'
                              : 'Total in paper'}
                            : {rowTotalQuestions} question
                            {rowTotalQuestions === 1 ? '' : 's'}
                            {effectivePaperType === 'COMBINED'
                              ? ` (${rowEssayMax} Essay + ${rowMcqMax} MCQ)`
                              : ''}
                            {rowRemainingQuestions !== undefined
                              ? ` · ${rowRemainingQuestions} remaining`
                              : ''}
                          </p>
                        )}
                      <div className="space-y-2 border-t border-slate-200 pt-2">
                        <Checkbox
                          id={`${row.id}-shared-paper`}
                          label="Shared with other lecturers?"
                          checked={Boolean(row.settingShare?.isShared)}
                          disabled={!rowTotalQuestions}
                          hint={
                            rowTotalQuestions
                              ? 'Check if multiple lecturers split this paper, then enter the questions done by you.'
                              : 'Enter total questions above to specify how many questions you did.'
                          }
                          onChange={(event) => {
                            if (event.target.checked && rowTotalQuestions) {
                              onShareChange(row.id, 'settingShare', {
                                isShared: true,
                                totalQuestions: rowTotalQuestions,
                                questionsClaimed: '0',
                                ...(effectivePaperType === 'COMBINED'
                                  ? {
                                      essayQuestionsClaimed: '0',
                                      mcqQuestionsClaimed: '0',
                                    }
                                  : {}),
                              });
                            } else {
                              onShareChange(row.id, 'settingShare', undefined);
                              if (markingSynced) {
                                onShareChange(
                                  row.id,
                                  'markingShare',
                                  undefined,
                                );
                              }
                            }
                          }}
                        />
                        {row.settingShare?.isShared &&
                          rowTotalQuestions !== undefined &&
                          rowTotalQuestions > 0 && (
                            <div className="space-y-2 rounded-control border border-blue-200 bg-blue-50/60 p-2.5">
                              {effectivePaperType === 'COMBINED' ? (
                                <>
                                  <Input
                                    id={`${row.id}-settingShare-essay`}
                                    label={`Essay questions done by you — paper ${index + 1}`}
                                    type="number"
                                    min={0}
                                    max={rowEssayMax}
                                    step={1}
                                    inputMode="numeric"
                                    value={
                                      row.settingShare.essayQuestionsClaimed ??
                                      '0'
                                    }
                                    hint={`Out of ${rowEssayMax} essay questions.`}
                                    {...(errors.find(
                                      (e) =>
                                        e.field ===
                                        `${row.id}-settingShare-essay`,
                                    )
                                      ? {
                                          error: errors.find(
                                            (e) =>
                                              e.field ===
                                              `${row.id}-settingShare-essay`,
                                          )!.message,
                                        }
                                      : {})}
                                    onChange={(event) => {
                                      const nextEssay = event.target.value;
                                      const currentMcq =
                                        row.settingShare?.mcqQuestionsClaimed ??
                                        '0';
                                      const essayNum = /^\d+$/.test(
                                        nextEssay.trim(),
                                      )
                                        ? Number(nextEssay.trim())
                                        : 0;
                                      const mcqNum = /^\d+$/.test(
                                        currentMcq.trim(),
                                      )
                                        ? Number(currentMcq.trim())
                                        : 0;
                                      updateYourShare({
                                        isShared: true,
                                        totalQuestions: rowTotalQuestions,
                                        questionsClaimed: String(
                                          essayNum + mcqNum,
                                        ),
                                        essayQuestionsClaimed: nextEssay,
                                        mcqQuestionsClaimed: currentMcq,
                                      });
                                    }}
                                  />
                                  <Input
                                    id={`${row.id}-settingShare-mcq`}
                                    label={`MCQ questions done by you — paper ${index + 1}`}
                                    type="number"
                                    min={0}
                                    max={rowMcqMax}
                                    step={1}
                                    inputMode="numeric"
                                    value={
                                      row.settingShare.mcqQuestionsClaimed ??
                                      '0'
                                    }
                                    hint={`Out of ${rowMcqMax} MCQ questions.`}
                                    {...(errors.find(
                                      (e) =>
                                        e.field ===
                                        `${row.id}-settingShare-mcq`,
                                    )
                                      ? {
                                          error: errors.find(
                                            (e) =>
                                              e.field ===
                                              `${row.id}-settingShare-mcq`,
                                          )!.message,
                                        }
                                      : {})}
                                    onChange={(event) => {
                                      const nextMcq = event.target.value;
                                      const currentEssay =
                                        row.settingShare
                                          ?.essayQuestionsClaimed ?? '0';
                                      const essayNum = /^\d+$/.test(
                                        currentEssay.trim(),
                                      )
                                        ? Number(currentEssay.trim())
                                        : 0;
                                      const mcqNum = /^\d+$/.test(
                                        nextMcq.trim(),
                                      )
                                        ? Number(nextMcq.trim())
                                        : 0;
                                      updateYourShare({
                                        isShared: true,
                                        totalQuestions: rowTotalQuestions,
                                        questionsClaimed: String(
                                          essayNum + mcqNum,
                                        ),
                                        essayQuestionsClaimed: currentEssay,
                                        mcqQuestionsClaimed: nextMcq,
                                      });
                                    }}
                                  />
                                </>
                              ) : (
                                <Input
                                  id={`${row.id}-settingShare-done`}
                                  label={`${effectivePaperType === 'MCQ' ? 'MCQ questions done by you' : 'Questions done by you'} — paper ${index + 1}`}
                                  type="number"
                                  min={1}
                                  max={rowTotalQuestions}
                                  step={1}
                                  inputMode="numeric"
                                  value={row.settingShare.questionsClaimed}
                                  hint={`Out of ${rowTotalQuestions} total questions.`}
                                  {...(errors.find(
                                    (e) =>
                                      e.field ===
                                      `${row.id}-settingShare-questions`,
                                  )
                                    ? {
                                        error: errors.find(
                                          (e) =>
                                            e.field ===
                                            `${row.id}-settingShare-questions`,
                                        )!.message,
                                      }
                                    : {})}
                                  onChange={(event) => {
                                    const nextVal = event.target.value;
                                    updateYourShare({
                                      isShared: true,
                                      totalQuestions: rowTotalQuestions,
                                      questionsClaimed: nextVal,
                                      ...(effectivePaperType === 'MCQ'
                                        ? { mcqQuestionsClaimed: nextVal }
                                        : { essayQuestionsClaimed: nextVal }),
                                    });
                                  }}
                                />
                              )}
                              {(() => {
                                const done = Number(
                                  row.settingShare.questionsClaimed,
                                );
                                const pct =
                                  Number.isFinite(done) &&
                                  done >= 0 &&
                                  rowTotalQuestions > 0
                                    ? Math.round(
                                        (done / rowTotalQuestions) * 100,
                                      )
                                    : 0;
                                return (
                                  <p className="text-xs font-semibold text-brand">
                                    Your share:{' '}
                                    {Number.isFinite(done) ? done : 0} of{' '}
                                    {rowTotalQuestions} questions ({pct}%)
                                  </p>
                                );
                              })()}
                              <Checkbox
                                id={`${row.id}-sync-marking-share`}
                                label="Apply same share to script marking"
                                checked={markingSynced}
                                onChange={(event) => {
                                  if (
                                    event.target.checked &&
                                    row.settingShare
                                  ) {
                                    onShareChange(
                                      row.id,
                                      'markingShare',
                                      row.settingShare,
                                    );
                                  } else {
                                    onShareChange(
                                      row.id,
                                      'markingShare',
                                      undefined,
                                    );
                                  }
                                }}
                              />
                            </div>
                          )}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <OptionSelect
                      id={`${row.id}-durationHours`}
                      label={`Duration (hours) — paper ${index + 1}`}
                      value={
                        row.durationHours &&
                        Number.isFinite(Number(row.durationHours))
                          ? String(Number(row.durationHours))
                          : row.durationHours
                      }
                      options={durations.map((duration) => ({
                        value: String(duration.hours),
                        label: duration.label,
                      }))}
                      placeholder={
                        !durationsReady
                          ? 'Load academic choices'
                          : durations.length
                            ? 'Select duration'
                            : 'No durations available'
                      }
                      disabled={!durationsReady || durations.length === 0}
                      required
                      className="min-w-48"
                      {...(errors.find(
                        (error) => error.field === `${row.id}-durationHours`,
                      )
                        ? {
                            error: errors.find(
                              (error) =>
                                error.field === `${row.id}-durationHours`,
                            )!.message,
                          }
                        : {})}
                      onChange={(event) =>
                        onChange(row.id, 'durationHours', event.target.value)
                      }
                    />
                  </TableCell>
                  {[
                    {
                      key: 'settingCount' as const,
                      optList: presets.paperSetting,
                    },
                    {
                      key: 'moderationCount' as const,
                      optList: presets.paperModeration,
                    },
                    {
                      key: 'translationCount' as const,
                      optList: presets.paperTranslation,
                    },
                  ].map(({ key, optList }) => (
                    <TableCell key={key}>
                      {quantityField(
                        row,
                        index,
                        key,
                        quantityLabels[key],
                        optList,
                        rowSettingUnavailable,
                      )}
                      {key === 'settingCount' &&
                        shareControls(row, 'settingShare', rowTotalQuestions)}
                    </TableCell>
                  ))}
                  <TableCell>
                    {formatEstimate(
                      estimatePaperBreakdown(row, rates)?.preparation ?? null,
                    )}
                  </TableCell>
                  <TableCell>
                    {quantityField(
                      row,
                      index,
                      'scriptCount',
                      quantityLabels.scriptCount,
                      presets.scriptsMarked,
                      rowSettingUnavailable,
                    )}
                    {shareControls(row, 'markingShare', rowTotalQuestions)}
                  </TableCell>
                  <TableCell>
                    {quantityField(
                      row,
                      index,
                      'secondMarkingCount',
                      quantityLabels.secondMarkingCount,
                      presets.secondMarking,
                      rowSettingUnavailable,
                    )}
                  </TableCell>
                  <TableCell>
                    {(() => {
                      if (!rates) return 'Unavailable';
                      const rowRates = effectiveMarkingRates(
                        row.examType,
                        rates,
                      );
                      return `${formatEstimate(rowRates.marking)} / ${rowRates.unit} · ${formatEstimate(rowRates.secondMarking)} / ${rowRates.unit}`;
                    })()}
                  </TableCell>
                  <TableCell>
                    {formatEstimate(
                      estimatePaperBreakdown(row, rates)?.marking ?? null,
                    )}
                  </TableCell>
                  <TableCell>
                    <Select
                      id={`${row.id}-assessmentUnit`}
                      label={`Assessment unit — paper ${index + 1}`}
                      value={row.assessmentUnit}
                      onChange={(event) =>
                        onChange(row.id, 'assessmentUnit', event.target.value)
                      }
                      className="min-w-40"
                    >
                      <option value="candidates">Candidates</option>
                      <option value="hours">Hours</option>
                    </Select>
                  </TableCell>
                  <TableCell>
                    {quantityField(
                      row,
                      index,
                      'assessmentQuantity',
                      `Assessment ${row.assessmentUnit}`,
                      row.assessmentUnit === 'candidates'
                        ? presets.assessmentCandidates
                        : ['0', '1', '2', '3', '4', '5', '6', '8', '10', '12'],
                      rowSettingUnavailable,
                    )}
                  </TableCell>
                  <TableCell>
                    {rates
                      ? formatEstimate(
                          row.assessmentUnit === 'hours'
                            ? rates.assessmentPerHour
                            : rates.assessmentPerCandidate,
                        )
                      : 'Unavailable'}
                  </TableCell>
                  <TableCell>
                    {formatEstimate(
                      estimatePaperBreakdown(row, rates)?.assessment ?? null,
                    )}
                  </TableCell>
                  <TableCell className="bg-success-subtle font-semibold">
                    {formatEstimate(
                      estimatePaperBreakdown(row, rates)?.total ?? null,
                    )}
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="ghost"
                      aria-label={`Remove paper ${index + 1}`}
                      onClick={() => onRemove(row.id)}
                    >
                      Remove
                    </Button>
                  </TableCell>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </div>
      {papers.length === 0 && (
        <p className="text-sm text-muted">No papers added.</p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Button id="add-paper" variant="ghost" onClick={onAdd}>
          + Add paper row
        </Button>
        <p className="rounded-control bg-success-subtle p-4 font-semibold text-brand">
          TOTAL PAYMENT ESTIMATE:{' '}
          <output>{formatEstimate(estimateTotal(papers, rates))}</output>
        </p>
      </div>
      <p className="text-sm text-muted">
        Row amounts and the total are estimates. The server-confirmed total is
        shown only after a successful submission response.
      </p>
    </section>
  );
}
