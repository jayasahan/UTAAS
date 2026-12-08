import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { Request, RequestStatus } from '../../../database/entities/request.entity';
import { RequestType } from '../../../database/entities/request-type.entity';
import { WorkflowTemplate } from '../../../database/entities/workflow-template.entity';
import {
  RequestStageHistory,
  StageAction,
} from '../../../database/entities/request-stage-history.entity';
import { AuditEvent } from '../../../database/entities/audit-event.entity';
import { User } from '../../../database/entities/user.entity';
import { enforceRequestAccessControl } from '../utils/access-control.util';
import { TrackingNumberService } from './tracking-number.service';
import {
  CreateGeneralReimbursementClaimDto,
  SaveGeneralReimbursementDraftDto,
} from '../dto/general-reimbursement-claim.dto';

@Injectable()
export class GeneralReimbursementClaimService {
  private readonly logger = new Logger(GeneralReimbursementClaimService.name);

  constructor(
    @InjectRepository(Request)
    private readonly requestRepo: Repository<Request>,
    @InjectRepository(RequestType)
    private readonly requestTypeRepo: Repository<RequestType>,
    @InjectRepository(WorkflowTemplate)
    private readonly workflowTemplateRepo: Repository<WorkflowTemplate>,
    private readonly trackingNumberService: TrackingNumberService,
    private readonly dataSource: DataSource,
  ) {}

  private calculateExpensesTotal(
    expenses: Array<{ amount?: number }> = [],
  ): { totalAmount: number; entriesCount: number } {
    let totalCents = 0;
    for (const entry of expenses) {
      const amt = Number(entry?.amount ?? 0);
      if (!Number.isFinite(amt) || amt < 0) {
        throw new BadRequestException('Expense amount must be a non-negative number');
      }
      totalCents += Math.round(amt * 100);
    }

    return {
      totalAmount: Number((totalCents / 100).toFixed(2)),
      entriesCount: expenses.length,
    };
  }

  /**
   * Save general reimbursement claim as a draft without triggering the workflow.
   */
  async saveDraft(
    user: User,
    dto: SaveGeneralReimbursementDraftDto,
    draftId?: string,
  ): Promise<Request> {
    const expenses = dto.expenses || [];
    const calculation = this.calculateExpensesTotal(expenses);

    const formData = {
      personal: dto.personal || {},
      voucherDetails: dto.voucherDetails || {},
      expenses,
      calculation,
      supportingDocuments: dto.supportingDocuments || [],
      declaration: dto.declaration ?? false,
      selectedDocumentCategory: dto.selectedDocumentCategory || 'RECEIPT',
      comments: dto.comments || '',
    };

    if (draftId) {
      const existing = await this.requestRepo.findOne({
        where: { id: draftId, applicantId: user.id },
      });

      if (!existing) {
        throw new NotFoundException(`Draft claim with ID ${draftId} not found`);
      }

      const isInitialDraft = existing.status === RequestStatus.DRAFT;
      const isReturnedForCorrection =
        existing.status === RequestStatus.RETURNED_FOR_CORRECTION &&
        existing.currentStageKey === 'LECTURER_CORRECTION';

      if (!isInitialDraft && !isReturnedForCorrection) {
        throw new BadRequestException('Cannot edit a claim that has already been submitted');
      }

      const preservedDocuments =
        dto.supportingDocuments !== undefined
          ? dto.supportingDocuments
          : existing.formData?.supportingDocuments || [];

      const preservedVoucherDetails =
        dto.voucherDetails !== undefined
          ? dto.voucherDetails
          : existing.formData?.voucherDetails || {};

      existing.formData = {
        ...existing.formData,
        ...formData,
        voucherDetails: preservedVoucherDetails,
        supportingDocuments: preservedDocuments,
      };
      existing.totalAmount = calculation.totalAmount;

      return await this.requestRepo.save(existing);
    }

    const { requestType, template } = await this.getGeneralReimbursementWorkflowContext();
    const trackingNumber = await this.trackingNumberService.generateTrackingNumber();

    const request = this.requestRepo.create({
      trackingNumber,
      requestTypeId: requestType.id,
      workflowTemplateId: template.id,
      applicantId: user.id,
      status: RequestStatus.DRAFT,
      currentStageKey: 'DRAFT',
      totalAmount: calculation.totalAmount,
      formData,
    });

    return await this.requestRepo.save(request);
  }

  /**
   * Validate, compute total, and submit a general reimbursement claim into the approval workflow.
   */
  async submitClaim(
    user: User,
    dto: CreateGeneralReimbursementClaimDto,
    draftId?: string,
  ): Promise<Request> {
    if (!dto.expenses || dto.expenses.length === 0) {
      throw new BadRequestException('At least one expense entry is required');
    }

    if (dto.declaration === false) {
      throw new BadRequestException('Applicant declaration must be accepted before submission');
    }

    const calculation = this.calculateExpensesTotal(dto.expenses);

    if (calculation.totalAmount <= 0) {
      throw new BadRequestException(
        'Invalid claim: Total reimbursement amount must be greater than zero.',
      );
    }

    const { requestType, template } = await this.getGeneralReimbursementWorkflowContext();

    return await this.dataSource.transaction(async (manager) => {
      let request: Request;

      if (draftId) {
        request = await manager.findOne(Request, {
          where: { id: draftId, applicantId: user.id },
        });

        if (!request) {
          throw new NotFoundException(`Draft claim with ID ${draftId} not found`);
        }

        if (request.status !== RequestStatus.DRAFT) {
          throw new BadRequestException('This claim has already been submitted to the workflow');
        }
      } else {
        const trackingNumber = await this.trackingNumberService.generateTrackingNumber();
        request = manager.create(Request, {
          trackingNumber,
          requestTypeId: requestType.id,
          workflowTemplateId: template.id,
          applicantId: user.id,
        });
      }

      const previousStatus = request.status || RequestStatus.DRAFT;
      request.status = RequestStatus.UNDER_REVIEW;
      request.currentStageKey = 'HEAD_OF_DEPARTMENT';
      request.totalAmount = calculation.totalAmount;
      request.formData = {
        personal: dto.personal || {},
        voucherDetails: dto.voucherDetails || {},
        expenses: dto.expenses,
        calculation,
        supportingDocuments: dto.supportingDocuments || [],
        declaration: dto.declaration ?? true,
        comments: dto.comments || '',
      };

      const savedRequest = await manager.save(Request, request);

      const stages = template.stages || [];
      const stageHistories: RequestStageHistory[] = [];

      for (const stg of stages) {
        const isStage0 = stg.order === 0;
        const isStage1 = stg.order === 1;

        const stageRow = manager.create(RequestStageHistory, {
          requestId: savedRequest.id,
          stageKey: stg.stageKey,
          stageName: stg.stageName,
          requiredRole: stg.requiredRole,
          stageOrder: stg.order,
          actorId: isStage0 ? user.id : null,
          action: isStage0 ? StageAction.APPROVED : StageAction.PENDING,
          comments: isStage0 ? dto.comments || 'General reimbursement claim submitted by applicant' : null,
          enteredAt: isStage0 || isStage1 ? new Date() : null,
          completedAt: isStage0 ? new Date() : null,
        });

        stageHistories.push(stageRow);
      }

      await manager.save(RequestStageHistory, stageHistories);

      const auditEvent = manager.create(AuditEvent, {
        requestId: savedRequest.id,
        actorId: user.id,
        actorName: user.fullName,
        actorRole: user.role,
        actionType: 'SUBMIT',
        previousStatus: String(previousStatus),
        newStatus: String(savedRequest.status),
        fieldDiff: {
          requestType: 'GENERAL_REIMBURSEMENT',
          totalAmount: calculation.totalAmount,
          entriesCount: calculation.entriesCount,
        },
        comment: dto.comments || 'General reimbursement claim submitted and routed to Head of Department',
      });

      await manager.save(AuditEvent, auditEvent);

      this.logger.log(
        `General reimbursement claim ${savedRequest.trackingNumber} submitted by ${user.email}. Routed to HOD.`,
      );

      return await manager.findOne(Request, {
        where: { id: savedRequest.id },
        relations: ['applicant', 'stageHistory', 'auditEvents'],
      });
    });
  }

  /**
   * Retrieve general reimbursement claim by ID with access control.
   */
  async getClaimById(id: string, user: User): Promise<Request> {
    const request = await this.requestRepo.findOne({
      where: { id },
      relations: ['applicant', 'stageHistory', 'auditEvents', 'applicant.department'],
    });

    if (!request) {
      throw new NotFoundException(`Claim with ID ${id} not found`);
    }

    enforceRequestAccessControl(request, user);

    return request;
  }

  private async getGeneralReimbursementWorkflowContext(): Promise<{
    requestType: RequestType;
    template: WorkflowTemplate;
  }> {
    const requestType = await this.requestTypeRepo.findOne({
      where: { code: 'GENERAL_REIMBURSEMENT' },
    });

    if (!requestType) {
      throw new NotFoundException(
        'General reimbursement request type not found. Please ensure database seed has completed.',
      );
    }

    const template = await this.workflowTemplateRepo.findOne({
      where: { requestTypeId: requestType.id, isActive: true },
      order: { version: 'DESC' },
    });

    if (!template) {
      throw new NotFoundException(
        'Active workflow template for general reimbursement not found. Please verify seeding.',
      );
    }

    return { requestType, template };
  }
}
