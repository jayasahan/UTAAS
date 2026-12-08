import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { PersonalInfoDto, SupportingDocumentDto } from './create-paper-marking-claim.dto';

export class GeneralVoucherDetailsDto {
  @ApiPropertyOptional({ example: '2026', description: 'Financial year (මුදල් වර්ෂය)' })
  @IsOptional()
  @IsString()
  financialYear?: string;

  @ApiPropertyOptional({ example: '02 — Academic & Teaching', description: 'Programme (වැඩ සටහන)' })
  @IsOptional()
  @IsString()
  programme?: string;

  @ApiPropertyOptional({
    example: '1201 — Stationery & Office Requisites',
    description: 'Expenditure item / object code (වැය විෂය)',
  })
  @IsOptional()
  @IsString()
  expenditureItem?: string;

  @ApiPropertyOptional({ example: 'Faculty of Engineering', description: 'Project (ව්‍යාපෘතිය)' })
  @IsOptional()
  @IsString()
  project?: string;

  @ApiPropertyOptional({
    example: 'Reimbursement for approved departmental laboratory consumables.',
    description: 'Overall claim description (විස්තරය)',
  })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({
    example: 'Dr. Hansana H.A.J.',
    description: 'Name of person or organization payable to (ට ගෙවිය යුතුයි)',
  })
  @IsOptional()
  @IsString()
  payableTo?: string;
}

export class GeneralExpenseRowDto {
  @ApiPropertyOptional({ example: '1', description: 'Client-side row identifier' })
  @IsOptional()
  id?: string | number;

  @ApiProperty({ example: '2026-11-15', description: 'Expense date (YYYY-MM-DD)' })
  @IsString()
  @IsNotEmpty()
  date: string;

  @ApiProperty({ example: 'Laboratory consumables for EC5060 project', description: 'Expense particulars / description' })
  @IsString()
  @IsNotEmpty()
  description: string;

  @ApiProperty({ example: 4500.5, description: 'Expense amount in LKR' })
  @IsNumber()
  @Min(0)
  amount: number;

  @ApiPropertyOptional({ example: 'Laboratory & Consumables', description: 'Optional expense category' })
  @IsOptional()
  @IsString()
  category?: string;

  @ApiPropertyOptional({ example: 'INV-2026-019', description: 'Optional receipt or invoice reference' })
  @IsOptional()
  @IsString()
  receiptNumber?: string;
}

export class PartialGeneralExpenseRowDto {
  @ApiPropertyOptional({ example: '1' })
  @IsOptional()
  id?: string | number;

  @ApiPropertyOptional({ example: '2026-11-15' })
  @IsOptional()
  @IsString()
  date?: string;

  @ApiPropertyOptional({ example: 'Travel to Colombo' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ example: 2500 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  amount?: number;

  @ApiPropertyOptional({ example: 'Travel & Subsistence' })
  @IsOptional()
  @IsString()
  category?: string;

  @ApiPropertyOptional({ example: 'INV-2026-019' })
  @IsOptional()
  @IsString()
  receiptNumber?: string;
}

export class CreateGeneralReimbursementClaimDto {
  @ApiPropertyOptional({ type: PersonalInfoDto, description: 'Applicant personal information' })
  @IsOptional()
  @ValidateNested()
  @Type(() => PersonalInfoDto)
  personal?: PersonalInfoDto;

  @ApiPropertyOptional({
    type: GeneralVoucherDetailsDto,
    description: 'Financial voucher details (financial year, programme, expenditure item, project, description, payable to)',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => GeneralVoucherDetailsDto)
  voucherDetails?: GeneralVoucherDetailsDto;

  @ApiProperty({ type: [GeneralExpenseRowDto], description: 'Expense entries claimed for reimbursement' })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => GeneralExpenseRowDto)
  expenses: GeneralExpenseRowDto[];

  @ApiPropertyOptional({ type: [SupportingDocumentDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SupportingDocumentDto)
  supportingDocuments?: SupportingDocumentDto[];

  @ApiPropertyOptional({ example: true, description: 'Applicant declaration acceptance' })
  @IsOptional()
  @IsBoolean()
  declaration?: boolean;

  @ApiPropertyOptional({ example: 'Reimbursement for approved workshop expenses.' })
  @IsOptional()
  @IsString()
  comments?: string;
}

export class SaveGeneralReimbursementDraftDto {
  @ApiPropertyOptional({ type: PersonalInfoDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => PersonalInfoDto)
  personal?: PersonalInfoDto;

  @ApiPropertyOptional({ type: GeneralVoucherDetailsDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => GeneralVoucherDetailsDto)
  voucherDetails?: GeneralVoucherDetailsDto;

  @ApiPropertyOptional({ type: [PartialGeneralExpenseRowDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PartialGeneralExpenseRowDto)
  expenses?: PartialGeneralExpenseRowDto[];

  @ApiPropertyOptional({ type: [SupportingDocumentDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SupportingDocumentDto)
  supportingDocuments?: SupportingDocumentDto[];

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  declaration?: boolean;

  @ApiPropertyOptional({ example: 'RECEIPT' })
  @IsOptional()
  @IsString()
  selectedDocumentCategory?: string;

  @ApiPropertyOptional({ example: 'Draft note' })
  @IsOptional()
  @IsString()
  comments?: string;
}
