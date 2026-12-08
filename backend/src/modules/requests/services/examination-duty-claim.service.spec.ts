import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ExaminationDutyClaimService } from './examination-duty-claim.service';
import { Request, RequestStatus } from '../../../database/entities/request.entity';
import { RequestType } from '../../../database/entities/request-type.entity';
import { WorkflowTemplate } from '../../../database/entities/workflow-template.entity';
import { TrackingNumberService } from './tracking-number.service';
import { User, UserRole } from '../../../database/entities/user.entity';

describe('ExaminationDutyClaimService', () => {
  let service: ExaminationDutyClaimService;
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
    id: 'rt-exam-duty-1',
    code: 'EXAMINATION_DUTY',
    name: 'Examination Duty Reimbursement Claim',
  } as RequestType;

  const mockTemplate = {
    id: 'wf-exam-duty-1',
    requestTypeId: 'rt-exam-duty-1',
    version: 1,
    stages: [
      { order: 0, stageKey: 'SUBMISSION', stageName: 'Lecturer Submission', requiredRole: UserRole.LECTURER },
      { order: 1, stageKey: 'HEAD_OF_DEPARTMENT', stageName: 'HOD Review', requiredRole: UserRole.HOD, isDepartmentScoped: true },
      { order: 2, stageKey: 'DEAN', stageName: 'Dean Approval', requiredRole: UserRole.DEAN },
      { order: 3, stageKey: 'EXAMINATION_OFFICE', stageName: 'Exam Office Verification', requiredRole: UserRole.EXAMINATION_OFFICER },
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
      generateTrackingNumber: jest.fn().mockResolvedValue('UTR-2026-0201'),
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
        ExaminationDutyClaimService,
        { provide: getRepositoryToken(Request), useValue: mockRequestRepo },
        { provide: getRepositoryToken(RequestType), useValue: mockRequestTypeRepo },
        { provide: getRepositoryToken(WorkflowTemplate), useValue: mockWorkflowTemplateRepo },
        { provide: TrackingNumberService, useValue: mockTrackingService },
        { provide: DataSource, useValue: mockDataSource },
      ],
    }).compile();

    service = module.get<ExaminationDutyClaimService>(ExaminationDutyClaimService);
  });

  it('should save a new draft and compute totalAmount server-side', async () => {
    const serviceDetails = {
      financialYear: '2026',
      programme: '02',
      project: '17',
      expenditureItem: '1409 — Examination Duties',
      examination: 'End Semester Examination — Semester 5 (2025/2026)',
      examinationCentreHall: 'Faculty of Engineering — Hall A',
      dutyPerformed: 'Invigilator',
    };
    const saved = await service.saveDraft(mockUser, {
      personal: {
        fullName: 'Dr. Hansana H.A.J.',
        department: 'EIE',
        address: 'Faculty of Engineering, Hapugala, Galle',
      },
      serviceDetails,
      duties: [
        { date: '2026-11-20', duty: 'Morning Invigilation', startTime: '09:00', endTime: '12:00', amount: 1500, dutyType: 'Chief Invigilator' },
        { date: '2026-11-21', duty: 'Afternoon Invigilation', startTime: '13:30', endTime: '16:30', amount: 1200, dutyType: 'Invigilator' },
      ],
    });

    expect(saved.status).toBe(RequestStatus.DRAFT);
    expect(saved.currentStageKey).toBe('DRAFT');
    expect(saved.totalAmount).toBe(2700);
    expect(saved.trackingNumber).toBe('UTR-2026-0201');
    expect(saved.formData.serviceDetails).toEqual(serviceDetails);
  });

  it('should update an existing draft and preserve existing supporting documents', async () => {
    mockRequestRepo.findOne.mockResolvedValue({
      id: 'draft-1',
      applicantId: mockUser.id,
      status: RequestStatus.DRAFT,
      currentStageKey: 'DRAFT',
      formData: {
        serviceDetails: {
          examination: 'End Semester Examination',
          examinationCentreHall: 'Hall A',
          dutyPerformed: 'Hall Supervisor',
        },
        supportingDocuments: [{ name: 'timetable.pdf', url: '/u/timetable.pdf', documentType: 'EXAM_TIMETABLE' }],
      },
    });

    const updated = await service.saveDraft(
      mockUser,
      {
        duties: [{ date: '2026-11-20', duty: 'Hall Supervision', amount: 1800 }],
      },
      'draft-1',
    );

    expect(updated.totalAmount).toBe(1800);
    expect(updated.formData.supportingDocuments).toHaveLength(1);
    expect(updated.formData.serviceDetails.examination).toBe('End Semester Examination');
    expect(mockTrackingService.generateTrackingNumber).not.toHaveBeenCalled();
  });

  it('should submit a valid examination duty claim and route to HEAD_OF_DEPARTMENT', async () => {
    const serviceDetails = {
      financialYear: '2026',
      programme: '02',
      project: '17',
      expenditureItem: '1409 — Examination Duties',
      examination: 'End Semester Examination — Semester 5 (2025/2026)',
      examinationCentreHall: 'Faculty of Engineering — Hall A',
      dutyPerformed: 'Hall Supervisor',
    };
    mockManager.findOne.mockResolvedValue({
      id: 'req-submitted-1',
      trackingNumber: 'UTR-2026-0201',
      status: RequestStatus.UNDER_REVIEW,
      currentStageKey: 'HEAD_OF_DEPARTMENT',
      totalAmount: 1500,
    });

    const result = await service.submitClaim(mockUser, {
      personal: { fullName: 'Dr. Hansana H.A.J.', designation: 'Senior Lecturer', department: 'EIE', staffId: 'ENG/AC/0101' },
      serviceDetails,
      duties: [
        { date: '2026-11-20', duty: 'EC5060 Final Exam', startTime: '09:00', endTime: '12:00', amount: 1500, dutyType: 'Chief Invigilator' },
      ],
      declaration: true,
    });

    expect(result.status).toBe(RequestStatus.UNDER_REVIEW);
    expect(result.currentStageKey).toBe('HEAD_OF_DEPARTMENT');
    expect(result.totalAmount).toBe(1500);
    expect(mockManager.save).toHaveBeenCalledTimes(3);
    expect(mockManager.save.mock.calls[0][1].formData.serviceDetails).toEqual(serviceDetails);
  });

  it('should reject submission when endTime is not after startTime, amount is zero, or declaration is false', async () => {
    await expect(
      service.submitClaim(mockUser, {
        duties: [
          { date: '2026-11-20', duty: 'Bad time', startTime: '12:00', endTime: '09:00', amount: 1500, dutyType: 'Invigilator' },
        ],
        declaration: true,
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.submitClaim(mockUser, {
        duties: [
          { date: '2026-11-20', duty: 'Zero', startTime: '09:00', endTime: '12:00', amount: 0, dutyType: 'Invigilator' },
        ],
        declaration: true,
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.submitClaim(mockUser, {
        duties: [
          { date: '2026-11-20', duty: 'Valid', startTime: '09:00', endTime: '12:00', amount: 1500, dutyType: 'Invigilator' },
        ],
        declaration: false,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('should throw NotFoundException when claim is missing', async () => {
    mockRequestRepo.findOne.mockResolvedValue(null);
    await expect(service.getClaimById('missing-id', mockUser)).rejects.toThrow(NotFoundException);
  });
});
