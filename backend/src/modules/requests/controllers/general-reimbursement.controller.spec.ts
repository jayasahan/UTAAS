import { Test, TestingModule } from '@nestjs/testing';
import { GeneralReimbursementController } from './general-reimbursement.controller';
import { GeneralReimbursementClaimService } from '../services/general-reimbursement-claim.service';
import { User, UserRole } from '../../../database/entities/user.entity';

describe('GeneralReimbursementController', () => {
  let controller: GeneralReimbursementController;
  let mockService: Record<string, jest.Mock>;

  const mockUser = {
    id: 'user-1',
    role: UserRole.LECTURER,
    department: { code: 'EIE' },
  } as unknown as User;

  beforeEach(async () => {
    mockService = {
      saveDraft: jest.fn().mockResolvedValue({ id: 'draft-1', status: 'DRAFT' }),
      submitClaim: jest.fn().mockResolvedValue({ id: 'req-1', status: 'UNDER_REVIEW' }),
      getClaimById: jest.fn().mockResolvedValue({ id: 'req-1' }),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [GeneralReimbursementController],
      providers: [{ provide: GeneralReimbursementClaimService, useValue: mockService }],
    }).compile();

    controller = module.get<GeneralReimbursementController>(GeneralReimbursementController);
  });

  it('should return standardized dropdown options for general reimbursement', () => {
    const result = controller.getFormDropdownOptions(mockUser);
    expect(result.designations.length).toBeGreaterThan(0);
    expect(result.departments.length).toBeGreaterThan(0);
    expect(result.staffMembers.length).toBeGreaterThan(0);
    expect(result.financialYears.length).toBeGreaterThan(0);
    expect(result.expenseCategories.length).toBeGreaterThan(0);
    expect(result.documentCategories.length).toBeGreaterThan(0);
    expect(result.userDepartmentCode).toBe('EIE');
  });

  it('should delegate draft saving to service', async () => {
    const dto = { expenses: [{ date: '2026-11-15', description: 'Stationery', amount: 500 }] };
    const res = await controller.saveDraft(mockUser, dto, 'draft-1');
    expect(mockService.saveDraft).toHaveBeenCalledWith(mockUser, dto, 'draft-1');
    expect(res.status).toBe('DRAFT');
  });

  it('should delegate claim submission to service', async () => {
    const dto = {
      expenses: [{ date: '2026-11-15', description: 'Travel', amount: 2500 }],
      declaration: true,
    };
    const res = await controller.submitClaim(mockUser, dto);
    expect(mockService.submitClaim).toHaveBeenCalledWith(mockUser, dto, undefined);
    expect(res.status).toBe('UNDER_REVIEW');
  });

  it('should delegate getClaimById to service', async () => {
    const res = await controller.getClaimById('req-1', mockUser);
    expect(mockService.getClaimById).toHaveBeenCalledWith('req-1', mockUser);
    expect(res.id).toBe('req-1');
  });
});
