import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  Query,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiQuery,
  ApiParam,
} from '@nestjs/swagger';
import { GeneralReimbursementClaimService } from '../services/general-reimbursement-claim.service';
import {
  CreateGeneralReimbursementClaimDto,
  SaveGeneralReimbursementDraftDto,
} from '../dto/general-reimbursement-claim.dto';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { User } from '../../../database/entities/user.entity';
import {
  DESIGNATION_OPTIONS,
  FACULTY_DEPARTMENT_OPTIONS,
  STAFF_DIRECTORY_OPTIONS,
} from '../constants/examination-options.constant';
import {
  GENERAL_REIMBURSEMENT_DOCUMENT_CATEGORIES,
  GENERAL_REIMBURSEMENT_EXPENSE_CATEGORIES,
  GENERAL_REIMBURSEMENT_FINANCIAL_YEAR_OPTIONS,
} from '../constants/general-reimbursement-options.constant';

@ApiTags('General Reimbursement Claims')
@Controller('requests/general-reimbursement')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class GeneralReimbursementController {
  constructor(private readonly claimService: GeneralReimbursementClaimService) {}

  @Get('options/form-dropdowns')
  @ApiOperation({
    summary: 'Get Standardized Form Dropdown Options for General Reimbursement',
    description:
      'Provides pre-configured dropdown choices for designations, departments, staff directory, expense categories, and document categories.',
  })
  @ApiResponse({ status: 200, description: 'Dropdown options retrieved' })
  getFormDropdownOptions(@CurrentUser() user?: User) {
    return {
      designations: DESIGNATION_OPTIONS,
      departments: FACULTY_DEPARTMENT_OPTIONS,
      staffMembers: STAFF_DIRECTORY_OPTIONS,
      financialYears: GENERAL_REIMBURSEMENT_FINANCIAL_YEAR_OPTIONS,
      expenseCategories: GENERAL_REIMBURSEMENT_EXPENSE_CATEGORIES,
      documentCategories: GENERAL_REIMBURSEMENT_DOCUMENT_CATEGORIES,
      userDepartmentCode: user?.department?.code || null,
    };
  }

  @Post('draft')
  @ApiOperation({
    summary: 'Save General Reimbursement Claim Draft',
    description:
      'Saves partial general reimbursement claim details (personal info, expense rows, supporting documents) without triggering the approval workflow.',
  })
  @ApiQuery({ name: 'draftId', required: false, description: 'Existing draft ID to update' })
  @ApiResponse({ status: 201, description: 'Draft saved successfully' })
  async saveDraft(
    @CurrentUser() user: User,
    @Body() dto: SaveGeneralReimbursementDraftDto,
    @Query('draftId') draftId?: string,
  ) {
    return await this.claimService.saveDraft(user, dto, draftId);
  }

  @Post('submit')
  @ApiOperation({
    summary: 'Submit General Reimbursement Claim into Approval Workflow',
    description:
      'Validates expense rows, calculates total amount server-side, assigns a tracking number, and transitions the claim to Stage 1 (HOD Review).',
  })
  @ApiQuery({ name: 'draftId', required: false, description: 'Optional draft ID to promote to submitted' })
  @ApiResponse({ status: 201, description: 'Claim successfully submitted and routed to HOD' })
  @ApiResponse({ status: 400, description: 'Validation failure or zero claim amount' })
  async submitClaim(
    @CurrentUser() user: User,
    @Body() dto: CreateGeneralReimbursementClaimDto,
    @Query('draftId') draftId?: string,
  ) {
    return await this.claimService.submitClaim(user, dto, draftId);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get General Reimbursement Claim Details',
    description: 'Retrieves claim details, expense entries, and current workflow stage.',
  })
  @ApiParam({ name: 'id', description: 'Claim UUID' })
  @ApiResponse({ status: 200, description: 'Claim details retrieved' })
  @ApiResponse({ status: 403, description: 'Forbidden: Accessing claims outside user role/department' })
  @ApiResponse({ status: 404, description: 'Claim not found' })
  async getClaimById(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ) {
    return await this.claimService.getClaimById(id, user);
  }
}
