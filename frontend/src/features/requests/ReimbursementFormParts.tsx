import { Button } from '../../components/common/Button';
import { Card } from '../../components/common/Card';
import { Input, Select } from '../../components/common/FormControls';
import { SelectableInput } from '../paper-marking/components/InformationStep';
import type {
  DepartmentOption,
  StaffDirectoryOption,
} from '../paper-marking/academicOptions';
import type { PersistedDocument } from '../paper-marking/persistence';
import {
  formatFileSize,
  type DocumentCategoryOption,
  type LocalDocument,
  type PersonalInfo,
} from './reimbursementShared';

export function SectionHeading({
  number,
  children,
}: {
  number: number;
  children: string;
}) {
  return (
    <h3 className="flex items-center gap-3 font-bold text-brand">
      <span
        aria-hidden="true"
        className="flex size-8 shrink-0 items-center justify-center rounded-control bg-success-subtle text-success-ink"
      >
        {number}
      </span>
      <span>{children}</span>
    </h3>
  );
}

export function SummaryValue({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-1 break-words text-ink">{value || 'Not provided'}</dd>
    </div>
  );
}

export function ReimbursementPersonalStep({
  idPrefix,
  personal,
  errors,
  profileAvailable,
  designations,
  departments,
  staffMembers,
  onChange,
  nextStepsSummary,
  referenceTitlePlaceholder = 'e.g., Semester 5 Claim',
  showAddress = false,
}: {
  idPrefix: string;
  personal: PersonalInfo;
  errors: Partial<Record<keyof PersonalInfo, string | undefined>>;
  profileAvailable: boolean;
  designations: readonly string[];
  departments: readonly DepartmentOption[];
  staffMembers: readonly StaffDirectoryOption[];
  onChange: (key: keyof PersonalInfo, value: string) => void;
  nextStepsSummary: string;
  referenceTitlePlaceholder?: string;
  showAddress?: boolean;
}) {
  const designationOptions = [
    ...designations.map((d) => ({ value: d, label: d })),
    ...(personal.designation && !designations.includes(personal.designation)
      ? [{ value: personal.designation, label: personal.designation }]
      : []),
  ];

  const departmentOptions = [
    ...departments.map((d) => ({ value: d.code, label: d.label })),
    ...(personal.department &&
    !departments.some(
      (d) => d.code === personal.department || d.label === personal.department,
    )
      ? [{ value: personal.department, label: personal.department }]
      : []),
  ];

  return (
    <>
      <Card className="space-y-6">
        <div className="space-y-2">
          <h2 className="text-xl font-bold text-brand">
            Step 1 — Personal & Application Information
          </h2>
          <p className="text-sm text-muted">
            {profileAvailable
              ? 'Your name, designation, department, and staff ID are prefilled from your university profile. Update any field if needed.'
              : 'Enter your staff details for review. An authenticated university profile is currently unavailable.'}
          </p>
        </div>
        <div className="grid gap-5 md:grid-cols-2">
          <Input
            id={`${idPrefix}-name`}
            label="Full name"
            required
            maxLength={200}
            value={personal.fullName}
            {...(errors.fullName ? { error: errors.fullName } : {})}
            onChange={(event) => onChange('fullName', event.target.value)}
          />
          <SelectableInput
            id={`${idPrefix}-designation`}
            label="Designation"
            required
            value={personal.designation}
            options={designationOptions}
            placeholder="Select designation"
            hint={
              profileAvailable && personal.designation
                ? 'Loaded from your university profile.'
                : 'Select your academic or administrative designation.'
            }
            {...(errors.designation ? { error: errors.designation } : {})}
            onChange={(val) => onChange('designation', val)}
          />
          <SelectableInput
            id={`${idPrefix}-department`}
            label="Department"
            required
            value={personal.department}
            options={departmentOptions}
            placeholder="Select department"
            hint={
              profileAvailable && personal.department
                ? 'Loaded from your university profile.'
                : 'Select your department from the dropdown.'
            }
            {...(errors.department ? { error: errors.department } : {})}
            onChange={(val) => onChange('department', val)}
          />
          <SelectableInput
            id={`${idPrefix}-staff-id`}
            label="Staff ID"
            required
            maxLength={50}
            value={personal.staffId}
            options={staffMembers.map((staff) => ({
              value: staff.staffId,
              label: `${staff.staffId} — ${staff.fullName} (${staff.departmentCode})`,
            }))}
            placeholder="Type or select staff ID"
            hint={
              profileAvailable && personal.staffId
                ? 'Loaded from your university profile. Type or select another ID.'
                : 'Type your staff ID or select from the staff directory.'
            }
            {...(errors.staffId ? { error: errors.staffId } : {})}
            onChange={(val) => {
              onChange('staffId', val);
              const matched = staffMembers.find(
                (staff) =>
                  staff.staffId.toLowerCase() === val.trim().toLowerCase(),
              );
              if (matched) {
                if (!personal.fullName.trim())
                  onChange('fullName', matched.fullName);
                if (!personal.designation.trim())
                  onChange('designation', matched.designation);
                if (!personal.department.trim())
                  onChange('department', matched.departmentCode);
              }
            }}
          />
          {showAddress && (
            <div className="md:col-span-2">
              <Input
                id={`${idPrefix}-address`}
                label="Address (optional)"
                placeholder="e.g., Faculty of Engineering, Hapugala, Galle"
                maxLength={300}
                value={personal.address ?? ''}
                hint="Mailing or residential address to accompany your attached department."
                onChange={(event) => onChange('address', event.target.value)}
              />
            </div>
          )}
          <div className="md:col-span-2">
            <Input
              id={`${idPrefix}-reference-title`}
              label="My Reference Title (optional — only visible to you)"
              placeholder={referenceTitlePlaceholder}
              maxLength={200}
              value={personal.referenceTitle}
              hint="Private label for finding your request later. Not printed on the official claim."
              onChange={(event) =>
                onChange('referenceTitle', event.target.value)
              }
            />
          </div>
        </div>
      </Card>
      <Card className="space-y-2">
        <h2 className="font-bold text-brand">Next steps</h2>
        <p className="text-sm text-muted">{nextStepsSummary}</p>
      </Card>
    </>
  );
}

export function ReimbursementDocumentsStep({
  idPrefix,
  categories,
  selectedCategory,
  onCategoryChange,
  localDocuments,
  uploadedDocuments,
  fileErrors,
  uploadStatus,
  uploadErrors,
  uploadsEnabled,
  onSelectFiles,
  onUpload,
  onRemoveLocal,
  onRemoveUploaded,
}: {
  idPrefix: string;
  categories: readonly DocumentCategoryOption[];
  selectedCategory: string;
  onCategoryChange: (value: string) => void;
  localDocuments: readonly LocalDocument[];
  uploadedDocuments: readonly PersistedDocument[];
  fileErrors: readonly string[];
  uploadStatus: Readonly<Record<string, 'uploading' | 'error'>>;
  uploadErrors: Readonly<Record<string, string>>;
  uploadsEnabled: boolean;
  onSelectFiles: (files: File[]) => void;
  onUpload: (doc: LocalDocument) => void;
  onRemoveLocal: (id: string) => void;
  onRemoveUploaded: (url: string) => void;
}) {
  const categoryLabel = (value: string) =>
    categories.find((entry) => entry.value === value)?.label ?? value;

  return (
    <Card className="space-y-5">
      <div className="space-y-2">
        <h2 className="text-xl font-bold text-brand">Supporting documents</h2>
        <p className="text-sm text-muted">
          Select PDF, PNG, or JPEG evidence, then upload each file before saving
          your draft or submitting the claim.
        </p>
      </div>
      <Select
        id={`${idPrefix}-document-category`}
        label="Document category"
        value={selectedCategory}
        onChange={(event) => onCategoryChange(event.target.value)}
      >
        {categories.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Select>
      <div className="rounded-control bg-blue-50 p-6">
        <Input
          id={`${idPrefix}-documents`}
          label="Select supporting documents"
          type="file"
          accept="application/pdf,image/png,image/jpeg"
          multiple
          hint="PDF, PNG, or JPEG; up to 10 MiB per file and 10 files."
          {...(fileErrors.length > 0 ? { error: fileErrors.join(' ') } : {})}
          onChange={(event) => {
            onSelectFiles(Array.from(event.currentTarget.files ?? []));
            event.currentTarget.value = '';
          }}
        />
      </div>
      <section
        aria-labelledby={`${idPrefix}-local-files-heading`}
        className="space-y-3"
      >
        <h3
          id={`${idPrefix}-local-files-heading`}
          className="font-semibold text-brand"
        >
          Locally selected documents ({localDocuments.length})
        </h3>
        {localDocuments.length === 0 ? (
          <p className="text-sm text-muted">No pending local files.</p>
        ) : (
          <ul className="space-y-2">
            {localDocuments.map((doc) => (
              <li
                key={doc.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-border p-3"
              >
                <div className="min-w-0 break-all">
                  <p className="text-sm font-semibold">{doc.file.name}</p>
                  <p className="text-xs text-muted">
                    {categoryLabel(doc.category)} ·{' '}
                    {formatFileSize(doc.file.size)} ·{' '}
                    {uploadStatus[doc.id] === 'uploading'
                      ? 'Uploading…'
                      : uploadStatus[doc.id] === 'error'
                        ? 'Upload failed'
                        : 'Not uploaded'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="primary"
                    pending={uploadStatus[doc.id] === 'uploading'}
                    disabled={
                      !uploadsEnabled || uploadStatus[doc.id] === 'uploading'
                    }
                    onClick={() => onUpload(doc)}
                  >
                    {uploadStatus[doc.id] === 'error'
                      ? 'Retry upload'
                      : 'Upload'}
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={uploadStatus[doc.id] === 'uploading'}
                    aria-label={`Remove ${doc.file.name}`}
                    onClick={() => onRemoveLocal(doc.id)}
                  >
                    Remove
                  </Button>
                </div>
                {uploadErrors[doc.id] && (
                  <p role="alert" className="w-full text-sm text-danger">
                    {uploadErrors[doc.id]}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      {uploadedDocuments.length > 0 && (
        <section
          aria-labelledby={`${idPrefix}-uploaded-files-heading`}
          className="space-y-3"
        >
          <h3
            id={`${idPrefix}-uploaded-files-heading`}
            className="font-semibold text-brand"
          >
            Uploaded supporting documents ({uploadedDocuments.length})
          </h3>
          <ul className="space-y-2">
            {uploadedDocuments.map((doc) => (
              <li
                key={doc.url}
                className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-success p-3"
              >
                <div className="min-w-0 break-all">
                  <p className="text-sm font-semibold">{doc.name}</p>
                  <p className="text-xs text-muted">
                    {categoryLabel(doc.documentType)}
                    {doc.size !== undefined
                      ? ` · ${formatFileSize(doc.size)}`
                      : ''}{' '}
                    · Server upload confirmed ·{' '}
                    {doc.attachedToClaim
                      ? 'Attached to saved draft'
                      : 'Will be attached on Save Draft or Submit'}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  aria-label={`Remove ${doc.name} from claim`}
                  onClick={() => onRemoveUploaded(doc.url)}
                >
                  Remove from claim
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Card>
  );
}
