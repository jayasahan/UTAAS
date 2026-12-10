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
import { ExaminationDutyClaimService } from '../services/examination-duty-claim.service';
import {
  CreateExaminationDutyClaimDto,
  SaveExaminationDutyDraftDto,
} from '../dto/examination-duty-claim.dto';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { User } from '../../../database/entities/user.entity';
import {
  ACADEMIC_YEAR_OPTIONS,
  DESIGNATION_OPTIONS,
  EXAM_TYPE_OPTIONS,
  FACULTY_DEPARTMENT_OPTIONS,
  SEMESTER_OPTIONS,
  STAFF_DIRECTORY_OPTIONS,
} from '../constants/examination-options.constant';
import {
  EXAMINATION_DUTY_DOCUMENT_CATEGORIES,
  EXAMINATION_DUTY_FINANCIAL_YEAR_OPTIONS,
  EXAMINATION_DUTY_SERVICE_ROLES,
  EXAMINATION_DUTY_TYPES,
} from '../constants/examination-duty-options.constant';

@ApiTags('Examination Duty Claims')
@Controller('requests/examination-duty')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class ExaminationDutyController {
  constructor(private readonly claimService: ExaminationDutyClaimService) {}

  @Get('options/form-dropdowns')
  @ApiOperation({
    summary: 'Get Standardized Form Dropdown Options for Examination Duty',
    description:
      'Provides pre-configured dropdown choices for designations, departments, staff directory, duty types, academic years, semesters, exam types, and document categories.',
  })
  @ApiResponse({ status: 200, description: 'Dropdown options retrieved' })
  getFormDropdownOptions(@CurrentUser() user?: User) {
    return {
      designations: DESIGNATION_OPTIONS,
      departments: FACULTY_DEPARTMENT_OPTIONS,
      staffMembers: STAFF_DIRECTORY_OPTIONS,
      financialYears: EXAMINATION_DUTY_FINANCIAL_YEAR_OPTIONS,
      serviceRoles: EXAMINATION_DUTY_SERVICE_ROLES,
      dutyTypes: EXAMINATION_DUTY_TYPES,
      academicYears: ACADEMIC_YEAR_OPTIONS,
      semesters: SEMESTER_OPTIONS,
      examTypes: EXAM_TYPE_OPTIONS,
      documentCategories: EXAMINATION_DUTY_DOCUMENT_CATEGORIES,
      userDepartmentCode: user?.department?.code || null,
    };
  }

  @Post('draft')
  @ApiOperation({
    summary: 'Save Examination Duty Claim Draft',
    description:
      'Saves partial examination duty claim details (personal info, duty entries, supporting documents) without triggering the approval workflow.',
  })
  @ApiQuery({ name: 'draftId', required: false, description: 'Existing draft ID to update' })
  @ApiResponse({ status: 201, description: 'Draft saved successfully' })
  async saveDraft(
    @CurrentUser() user: User,
    @Body() dto: SaveExaminationDutyDraftDto,
    @Query('draftId') draftId?: string,
  ) {
    return await this.claimService.saveDraft(user, dto, draftId);
  }

  @Post('submit')
  @ApiOperation({
    summary: 'Submit Examination Duty Claim into Approval Workflow',
    description:
      'Validates duty entries and time ranges, calculates total amount server-side, assigns a tracking number, and transitions the claim to Stage 1 (HOD Review).',
  })
  @ApiQuery({ name: 'draftId', required: false, description: 'Optional draft ID to promote to submitted' })
  @ApiResponse({ status: 201, description: 'Claim successfully submitted and routed to HOD' })
  @ApiResponse({ status: 400, description: 'Validation failure, invalid time range, or zero claim amount' })
  async submitClaim(
    @CurrentUser() user: User,
    @Body() dto: CreateExaminationDutyClaimDto,
    @Query('draftId') draftId?: string,
  ) {
    return await this.claimService.submitClaim(user, dto, draftId);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get Examination Duty Claim Details',
    description: 'Retrieves claim details, duty entries, and current workflow stage.',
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
