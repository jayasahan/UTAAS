import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { GeneralReimbursementClaimService } from './general-reimbursement-claim.service';
import { Request, RequestStatus } from '../../../database/entities/request.entity';
import { RequestType } from '../../../database/entities/request-type.entity';
import { WorkflowTemplate } from '../../../database/entities/workflow-template.entity';
import { TrackingNumberService } from './tracking-number.service';
import { User, UserRole } from '../../../database/entities/user.entity';

describe('GeneralReimbursementClaimService', () => {
  let service: GeneralReimbursementClaimService;
  let mockRequestRepo: Record<string, jest.Mock>;
  let mockRequestTypeRepo: Record<string, jest.Mock>;
  let mockWorkflowTemplateRepo: Record<string, jest.Mock>;
  let mockTrackingService: Record<string, jest.Mock>;
  let mockManager: Record<string, jest.Mock>;
  let mockDataSource: { transaction: jest.Mock };

  const mockUser = {
    id: 'user-lecturer-1',
    fullName: 'Dr. Hansana H.A.J.',
    email: 'lecturer@eng.ruh.ac.lk',
    role: UserRole.LECTURER,
    departmentId: 'dept-eie',
  } as unknown as User;

  const mockRequestType = {
    id: 'rt-general-1',
    code: 'GENERAL_REIMBURSEMENT',
    name: 'General Reimbursement Claim',
  } as RequestType;

  const mockTemplate = {
    id: 'wf-general-1',
    requestTypeId: 'rt-general-1',
    version: 1,
    stages: [
      { order: 0, stageKey: 'SUBMISSION', stageName: 'Lecturer Submission', requiredRole: UserRole.LECTURER },
      { order: 1, stageKey: 'HEAD_OF_DEPARTMENT', stageName: 'HOD Review', requiredRole: UserRole.HOD, isDepartmentScoped: true },
      { order: 2, stageKey: 'DEAN', stageName: 'Dean Approval', requiredRole: UserRole.DEAN },
    ],
  } as unknown as WorkflowTemplate;

  beforeEach(async () => {
    mockRequestRepo = {
      findOne: jest.fn(),
      create: jest.fn((dto) => ({ ...dto })),
      save: jest.fn((entity) => Promise.resolve({ id: entity.id || 'req-1', ...entity })),
    };

    mockRequestTypeRepo = {
      findOne: jest.fn().mockResolvedValue(mockRequestType),
    };

    mockWorkflowTemplateRepo = {
      findOne: jest.fn().mockResolvedValue(mockTemplate),
    };

    mockTrackingService = {
      generateTrackingNumber: jest.fn().mockResolvedValue('UTR-2026-0101'),
    };

    mockManager = {
      findOne: jest.fn(),
      create: jest.fn((_entity, dto) => ({ ...dto })),
      save: jest.fn((_entity, entity) => {
        if (Array.isArray(entity)) return Promise.resolve(entity);
        return Promise.resolve({ id: entity.id || 'req-submitted-1', ...entity });
      }),
    };

    mockDataSource = {
      transaction: jest.fn((cb) => cb(mockManager)),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GeneralReimbursementClaimService,
        { provide: getRepositoryToken(Request), useValue: mockRequestRepo },
        { provide: getRepositoryToken(RequestType), useValue: mockRequestTypeRepo },
        { provide: getRepositoryToken(WorkflowTemplate), useValue: mockWorkflowTemplateRepo },
        { provide: TrackingNumberService, useValue: mockTrackingService },
        { provide: DataSource, useValue: mockDataSource },
      ],
    }).compile();

    service = module.get<GeneralReimbursementClaimService>(GeneralReimbursementClaimService);
  });

  it('should save a new draft and compute totalAmount server-side', async () => {
    const voucherDetails = {
      financialYear: '2026',
      programme: '02 — Academic & Teaching',
      expenditureItem: '1201 — Stationery & Office Requisites',
      project: 'Faculty of Engineering',
      description: 'Laboratory cables and printing materials',
      payableTo: 'Dr. Hansana H.A.J.',
    };
    const saved = await service.saveDraft(mockUser, {
      personal: { fullName: 'Dr. Hansana H.A.J.', department: 'EIE' },
      voucherDetails,
      expenses: [
        { date: '2026-11-10', description: 'Lab cables', amount: 1250.5 },
        { date: '2026-11-12', description: 'Printing', amount: 749.5 },
      ],
    });

    expect(saved.status).toBe(RequestStatus.DRAFT);
    expect(saved.currentStageKey).toBe('DRAFT');
    expect(saved.totalAmount).toBe(2000);
    expect(saved.trackingNumber).toBe('UTR-2026-0101');
    expect(saved.formData.voucherDetails).toEqual(voucherDetails);
  });

  it('should update an existing draft without creating a new tracking number', async () => {
    mockRequestRepo.findOne.mockResolvedValue({
      id: 'draft-1',
      applicantId: mockUser.id,
      status: RequestStatus.DRAFT,
      currentStageKey: 'DRAFT',
      formData: {
        voucherDetails: {
          financialYear: '2026',
          programme: '02 — Academic',
          expenditureItem: '1201',
          project: 'EIE',
          description: 'Stationery claim',
          payableTo: 'Dr. Hansana H.A.J.',
        },
        supportingDocuments: [{ name: 'old.pdf', url: '/u/old.pdf', documentType: 'RECEIPT' }],
      },
    });

    const updated = await service.saveDraft(
      mockUser,
      {
        expenses: [{ date: '2026-11-14', description: 'Stationery', amount: 500 }],
      },
      'draft-1',
    );

    expect(updated.totalAmount).toBe(500);
    expect(updated.formData.supportingDocuments).toHaveLength(1);
    expect(updated.formData.voucherDetails.financialYear).toBe('2026');
    expect(mockTrackingService.generateTrackingNumber).not.toHaveBeenCalled();
  });

  it('should submit a valid general reimbursement claim and route to HEAD_OF_DEPARTMENT', async () => {
    const voucherDetails = {
      financialYear: '2026',
      programme: '02 — Academic & Teaching',
      expenditureItem: '1409 — Other Services',
      project: 'Faculty of Engineering',
      description: 'Workshop registration reimbursement',
      payableTo: 'Dr. Hansana H.A.J.',
    };
    mockManager.findOne.mockResolvedValue({
      id: 'req-submitted-1',
      trackingNumber: 'UTR-2026-0101',
      status: RequestStatus.UNDER_REVIEW,
      currentStageKey: 'HEAD_OF_DEPARTMENT',
      totalAmount: 3500,
    });

    const result = await service.submitClaim(mockUser, {
      personal: { fullName: 'Dr. Hansana H.A.J.', designation: 'Senior Lecturer', department: 'EIE', staffId: 'ENG/AC/0101' },
      voucherDetails,
      expenses: [{ date: '2026-11-15', description: 'Workshop fee', amount: 3500 }],
      declaration: true,
    });

    expect(result.status).toBe(RequestStatus.UNDER_REVIEW);
    expect(result.currentStageKey).toBe('HEAD_OF_DEPARTMENT');
    expect(result.totalAmount).toBe(3500);
    expect(mockManager.save).toHaveBeenCalledTimes(3); // Request, StageHistory[], AuditEvent
    expect(mockManager.save.mock.calls[0][1].formData.voucherDetails).toEqual(voucherDetails);
  });

  it('should reject submission when total amount is zero or declaration is false', async () => {
    await expect(
      service.submitClaim(mockUser, {
        expenses: [{ date: '2026-11-15', description: 'Zero', amount: 0 }],
        declaration: true,
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.submitClaim(mockUser, {
        expenses: [{ date: '2026-11-15', description: 'Fee', amount: 1000 }],
        declaration: false,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('should throw NotFoundException when claim is missing', async () => {
    mockRequestRepo.findOne.mockResolvedValue(null);
    await expect(service.getClaimById('missing-id', mockUser)).rejects.toThrow(NotFoundException);
  });
});
