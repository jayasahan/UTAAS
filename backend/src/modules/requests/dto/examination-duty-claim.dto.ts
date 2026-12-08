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

export class ExaminationDutyServiceDetailsDto {
  @ApiPropertyOptional({
    example: '2026',
    description: 'Financial year (මුදල් වර්ෂය)',
  })
  @IsOptional()
  @IsString()
  financialYear?: string;

  @ApiPropertyOptional({
    example: '02',
    description: 'Programme code / name (වැඩ සටහන 02)',
  })
  @IsOptional()
  @IsString()
  programme?: string;

  @ApiPropertyOptional({
    example: '17',
    description: 'Project code / name (ව්‍යාපෘතිය 17)',
  })
  @IsOptional()
  @IsString()
  project?: string;

  @ApiPropertyOptional({
    example: '1409 — Examination Duties',
    description: 'Expenditure item / object code (වැය විෂය)',
  })
  @IsOptional()
  @IsString()
  expenditureItem?: string;

  @ApiPropertyOptional({
    example: 'End Semester Examination — Semester 5 (2025/2026)',
    description: 'Examination name (පරීක්ෂණය)',
  })
  @IsOptional()
  @IsString()
  examination?: string;

  @ApiPropertyOptional({
    example: 'Faculty of Engineering — Hall A',
    description: 'Examination centre / hall (විභාග මධ්‍යස්ථානය ශාලා)',
  })
  @IsOptional()
  @IsString()
  examinationCentreHall?: string;

  @ApiPropertyOptional({
    example: 'Invigilator',
    description: 'Examination duty performed (ඉටු කළ විභාග සේවය)',
  })
  @IsOptional()
  @IsString()
  dutyPerformed?: string;
}

export class ExaminationDutyEntryDto {
  @ApiPropertyOptional({ example: '1', description: 'Client-side row identifier' })
  @IsOptional()
  id?: string | number;

  @ApiProperty({ example: '2026-11-20', description: 'Duty date (YYYY-MM-DD)' })
  @IsString()
  @IsNotEmpty()
  date: string;

  @ApiProperty({ example: 'EC5060 End Semester Invigilation - Hall A', description: 'Examination duty description' })
  @IsString()
  @IsNotEmpty()
  duty: string;

  @ApiProperty({ example: '09:00', description: 'Duty start time (HH:MM)' })
  @IsString()
  @IsNotEmpty()
  startTime: string;

  @ApiProperty({ example: '12:00', description: 'Duty end time (HH:MM)' })
  @IsString()
  @IsNotEmpty()
  endTime: string;

  @ApiProperty({ example: 1500, description: 'Claimed payment amount in LKR' })
  @IsNumber()
  @Min(0)
  amount: number;

  @ApiProperty({ example: 'Chief Invigilator', description: 'Duty role / type' })
  @IsString()
  @IsNotEmpty()
  dutyType: string;

  @ApiPropertyOptional({ example: 'Morning session, 45 candidates', description: 'Optional remarks or reference' })
  @IsOptional()
  @IsString()
  remarks?: string;
}

export class PartialExaminationDutyEntryDto {
  @ApiPropertyOptional({ example: '1' })
  @IsOptional()
  id?: string | number;

  @ApiPropertyOptional({ example: '2026-11-20' })
  @IsOptional()
  @IsString()
  date?: string;

  @ApiPropertyOptional({ example: 'EC5060 Invigilation' })
  @IsOptional()
  @IsString()
  duty?: string;

  @ApiPropertyOptional({ example: '09:00' })
  @IsOptional()
  @IsString()
  startTime?: string;

  @ApiPropertyOptional({ example: '12:00' })
  @IsOptional()
  @IsString()
  endTime?: string;

  @ApiPropertyOptional({ example: 1500 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  amount?: number;

  @ApiPropertyOptional({ example: 'Invigilator' })
  @IsOptional()
  @IsString()
  dutyType?: string;

  @ApiPropertyOptional({ example: 'Session remarks' })
  @IsOptional()
  @IsString()
  remarks?: string;
}

export class CreateExaminationDutyClaimDto {
  @ApiPropertyOptional({ type: PersonalInfoDto, description: 'Applicant personal information' })
  @IsOptional()
  @ValidateNested()
  @Type(() => PersonalInfoDto)
  personal?: PersonalInfoDto;

  @ApiPropertyOptional({
    type: ExaminationDutyServiceDetailsDto,
    description: 'Examination service details (examination, examination centre/hall, duty performed)',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => ExaminationDutyServiceDetailsDto)
  serviceDetails?: ExaminationDutyServiceDetailsDto;

  @ApiProperty({ type: [ExaminationDutyEntryDto], description: 'Examination duty entries claimed' })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ExaminationDutyEntryDto)
  duties: ExaminationDutyEntryDto[];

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

  @ApiPropertyOptional({ example: 'Invigilation duty claim for Semester 5 examinations.' })
  @IsOptional()
  @IsString()
  comments?: string;
}

export class SaveExaminationDutyDraftDto {
  @ApiPropertyOptional({ type: PersonalInfoDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => PersonalInfoDto)
  personal?: PersonalInfoDto;

  @ApiPropertyOptional({ type: ExaminationDutyServiceDetailsDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ExaminationDutyServiceDetailsDto)
  serviceDetails?: ExaminationDutyServiceDetailsDto;

  @ApiPropertyOptional({ type: [PartialExaminationDutyEntryDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PartialExaminationDutyEntryDto)
  duties?: PartialExaminationDutyEntryDto[];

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

  @ApiPropertyOptional({ example: 'APPOINTMENT_LETTER' })
  @IsOptional()
  @IsString()
  selectedDocumentCategory?: string;

  @ApiPropertyOptional({ example: 'Draft note' })
  @IsOptional()
  @IsString()
  comments?: string;
}
