import { Card } from '../../components/common/Card';
import { Table, TableCell, TableHead } from '../../components/common/Table';
import { restoreExamDutyServiceDetails } from '../examination-duty/persistence';
import { restoreGeneralVoucherDetails } from '../general-reimbursement/persistence';
import {
  formatLkrAmount,
  restorePersonalInfo,
  stringOrEmpty,
} from './reimbursementShared';

interface ExpenseSummaryRow {
  key: string;
  date: string;
  description: string;
  category: string;
  receiptNumber: string;
  amount: number | null;
}

interface DutySummaryRow {
  key: string;
  date: string;
  duty: string;
  startTime: string;
  endTime: string;
  dutyType: string;
  remarks: string;
  amount: number | null;
}

interface DocumentSummaryRow {
  key: string;
  name: string;
  documentType: string;
}

function finiteAmount(value: unknown): number | null {
  const num = typeof value === 'string' && value.trim() ? Number(value) : value;
  return typeof num === 'number' && Number.isFinite(num) && num >= 0
    ? num
    : null;
}

function readExpenseRows(
  formData: Record<string, unknown>,
): ExpenseSummaryRow[] {
  if (!Array.isArray(formData.expenses)) return [];
  return formData.expenses.map((entry, index) => {
    const row =
      entry && typeof entry === 'object' && !Array.isArray(entry)
        ? (entry as Record<string, unknown>)
        : {};
    return {
      key: `${stringOrEmpty(row.id) || 'expense'}-${index}`,
      date: stringOrEmpty(row.date),
      description: stringOrEmpty(row.description),
      category: stringOrEmpty(row.category),
      receiptNumber: stringOrEmpty(row.receiptNumber),
      amount: finiteAmount(row.amount),
    };
  });
}

function readDutyRows(formData: Record<string, unknown>): DutySummaryRow[] {
  if (!Array.isArray(formData.duties)) return [];
  return formData.duties.map((entry, index) => {
    const row =
      entry && typeof entry === 'object' && !Array.isArray(entry)
        ? (entry as Record<string, unknown>)
        : {};
    return {
      key: `${stringOrEmpty(row.id) || 'duty'}-${index}`,
      date: stringOrEmpty(row.date),
      duty: stringOrEmpty(row.duty),
      startTime: stringOrEmpty(row.startTime),
      endTime: stringOrEmpty(row.endTime),
      dutyType: stringOrEmpty(row.dutyType),
      remarks: stringOrEmpty(row.remarks),
      amount: finiteAmount(row.amount),
    };
  });
}

function readDocuments(
  formData: Record<string, unknown>,
): DocumentSummaryRow[] {
  if (!Array.isArray(formData.supportingDocuments)) return [];
  return formData.supportingDocuments.map((entry, index) => {
    const row =
      entry && typeof entry === 'object' && !Array.isArray(entry)
        ? (entry as Record<string, unknown>)
        : {};
    return {
      key: `${stringOrEmpty(row.url) || 'doc'}-${index}`,
      name: stringOrEmpty(row.name) || `Document ${index + 1}`,
      documentType: stringOrEmpty(row.documentType),
    };
  });
}

export function ReimbursementClaimDetails({
  kind,
  formData,
  requestType,
}: {
  kind: 'general-reimbursement' | 'examination-duty';
  formData: Record<string, unknown>;
  requestType: string | null;
}) {
  const personal = restorePersonalInfo(formData);
  const voucherDetails =
    kind === 'general-reimbursement'
      ? restoreGeneralVoucherDetails(formData)
      : null;
  const voucherFields = voucherDetails
    ? [
        ['Financial year', voucherDetails.financialYear],
        ['Programme', voucherDetails.programme],
        ['Expenditure item', voucherDetails.expenditureItem],
        ['Project', voucherDetails.project],
        ['Description', voucherDetails.description],
        ['Payable to', voucherDetails.payableTo],
      ].filter(([, value]) => Boolean(value))
    : [];
  const serviceDetails =
    kind === 'examination-duty'
      ? restoreExamDutyServiceDetails(formData)
      : null;
  const serviceFields = serviceDetails
    ? [
        ['Financial year', serviceDetails.financialYear],
        ['Programme', serviceDetails.programme],
        ['Project', serviceDetails.project],
        ['Expenditure item', serviceDetails.expenditureItem],
        ['Examination', serviceDetails.examination],
        ['Examination centre / hall', serviceDetails.examinationCentreHall],
        ['Examination duty performed', serviceDetails.dutyPerformed],
      ].filter(([, value]) => Boolean(value))
    : [];
  const expenses =
    kind === 'general-reimbursement' ? readExpenseRows(formData) : [];
  const duties = kind === 'examination-duty' ? readDutyRows(formData) : [];
  const documents = readDocuments(formData);
  const comments = stringOrEmpty(formData.comments);

  const personalFields = [
    ['Applicant', personal.fullName],
    ['Designation', personal.designation],
    ['Department', personal.department],
    ['Staff ID', personal.staffId],
    ...(personal.address ? ([['Address', personal.address]] as const) : []),
    ...(personal.referenceTitle
      ? ([['Reference title', personal.referenceTitle]] as const)
      : []),
  ].filter(([, value]) => Boolean(value));

  return (
    <div className="space-y-6">
      <Card>
        <h2 className="text-lg font-bold text-brand">Claim information</h2>
        <dl className="mt-4 grid min-w-0 gap-4 sm:grid-cols-2">
          <div>
            <dt className="text-sm text-muted">Request type</dt>
            <dd className="font-semibold text-ink">
              {requestType ??
                (kind === 'general-reimbursement'
                  ? 'General Reimbursement Claim'
                  : 'Examination Duty Reimbursement Claim')}
            </dd>
          </div>
          {personalFields.map(([label, value]) => (
            <div key={label} className="min-w-0 [overflow-wrap:anywhere]">
              <dt className="text-sm text-muted">{label}</dt>
              <dd className="font-semibold text-ink">{value}</dd>
            </div>
          ))}
        </dl>
        {comments && (
          <div className="mt-4 border-t border-border pt-4">
            <p className="text-sm text-muted">Applicant remarks</p>
            <p className="mt-1 text-sm text-ink">{comments}</p>
          </div>
        )}
      </Card>

      {kind === 'general-reimbursement' && (
        <Card className="space-y-4">
          <h2 className="text-lg font-bold text-brand">Expense particulars</h2>
          {voucherFields.length > 0 && (
            <dl className="grid min-w-0 gap-4 border-b border-border pb-4 sm:grid-cols-2">
              {voucherFields.map(([label, value]) => (
                <div
                  key={label}
                  className={`min-w-0 [overflow-wrap:anywhere]${label === 'Description' || label === 'Payable to' ? ' sm:col-span-2' : ''}`}
                >
                  <dt className="text-sm text-muted">{label}</dt>
                  <dd className="whitespace-pre-wrap font-semibold text-ink">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {expenses.length === 0 ? (
            <p className="text-sm text-muted">No expense entries recorded.</p>
          ) : (
            <Table caption="Claimed expense entries">
              <thead>
                <tr>
                  <TableHead>Date</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Receipt / Ref</TableHead>
                  <TableHead>Amount</TableHead>
                </tr>
              </thead>
              <tbody>
                {expenses.map((row) => (
                  <tr key={row.key}>
                    <TableCell>{row.date || '—'}</TableCell>
                    <TableCell>{row.description || '—'}</TableCell>
                    <TableCell>{row.category || '—'}</TableCell>
                    <TableCell>{row.receiptNumber || '—'}</TableCell>
                    <TableCell>
                      {row.amount !== null ? formatLkrAmount(row.amount) : '—'}
                    </TableCell>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      )}

      {kind === 'examination-duty' && (
        <Card className="space-y-4">
          <h2 className="text-lg font-bold text-brand">
            Examination duty particulars
          </h2>
          {serviceFields.length > 0 && (
            <dl className="grid min-w-0 gap-4 border-b border-border pb-4 sm:grid-cols-2">
              {serviceFields.map(([label, value]) => (
                <div
                  key={label}
                  className={`min-w-0 [overflow-wrap:anywhere]${label === 'Examination' ? ' sm:col-span-2' : ''}`}
                >
                  <dt className="text-sm text-muted">{label}</dt>
                  <dd className="font-semibold text-ink">{value}</dd>
                </div>
              ))}
            </dl>
          )}
          {duties.length === 0 ? (
            <p className="text-sm text-muted">No duty entries recorded.</p>
          ) : (
            <Table caption="Claimed examination duty entries">
              <thead>
                <tr>
                  <TableHead>Date</TableHead>
                  <TableHead>Duty</TableHead>
                  <TableHead>Time</TableHead>
                  <TableHead>Duty type</TableHead>
                  <TableHead>Remarks</TableHead>
                  <TableHead>Amount</TableHead>
                </tr>
              </thead>
              <tbody>
                {duties.map((row) => (
                  <tr key={row.key}>
                    <TableCell>{row.date || '—'}</TableCell>
                    <TableCell>{row.duty || '—'}</TableCell>
                    <TableCell>
                      {row.startTime || row.endTime
                        ? `${row.startTime || '—'}–${row.endTime || '—'}`
                        : '—'}
                    </TableCell>
                    <TableCell>{row.dutyType || '—'}</TableCell>
                    <TableCell>{row.remarks || '—'}</TableCell>
                    <TableCell>
                      {row.amount !== null ? formatLkrAmount(row.amount) : '—'}
                    </TableCell>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      )}

      {documents.length > 0 && (
        <Card className="space-y-3">
          <h2 className="text-lg font-bold text-brand">
            Supporting documents ({documents.length})
          </h2>
          <ul className="space-y-2 text-sm">
            {documents.map((doc) => (
              <li
                key={doc.key}
                className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-border p-3"
              >
                <span className="break-all font-semibold text-ink">
                  {doc.name}
                </span>
                {doc.documentType && (
                  <span className="text-xs text-muted">
                    {doc.documentType.replaceAll('_', ' ')}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
