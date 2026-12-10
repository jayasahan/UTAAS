import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialDemoSchema1786300000000 implements MigrationInterface {
  name = 'InitialDemoSchema1786300000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    const statements = [
      'CREATE EXTENSION IF NOT EXISTS "uuid-ossp"',
      `CREATE TYPE "users_role_enum" AS ENUM ('LECTURER', 'HOD', 'DEAN', 'EXAMINATION_OFFICER', 'FINANCIAL_OFFICER', 'ASSISTANT_BURSAR', 'ADMIN')`,
      `CREATE TYPE "requests_status_enum" AS ENUM ('DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'RETURNED_FOR_CORRECTION', 'APPROVED', 'REJECTED', 'SETTLED')`,
      `CREATE TYPE "request_stage_history_requiredrole_enum" AS ENUM ('LECTURER', 'HOD', 'DEAN', 'EXAMINATION_OFFICER', 'FINANCIAL_OFFICER', 'ASSISTANT_BURSAR', 'ADMIN')`,
      `CREATE TYPE "request_stage_history_action_enum" AS ENUM ('PENDING', 'SUBMITTED', 'APPROVED', 'REJECT_RETURN', 'APPROVE_PAYOUT', 'DIRECT_QUERY', 'RESUBMITTED')`,
      `CREATE TABLE "departments" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "code" character varying(20) NOT NULL,
        "name" character varying(150) NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_departments_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_departments_code" UNIQUE ("code")
      )`,
      `CREATE TABLE "users" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "email" character varying(150) NOT NULL,
        "fullName" character varying(150) NOT NULL,
        "role" "users_role_enum" NOT NULL DEFAULT 'LECTURER',
        "passwordHash" character varying,
        "tokenVersion" integer NOT NULL DEFAULT 0,
        "designation" character varying(150),
        "staffId" character varying(50),
        "departmentId" uuid,
        "isActive" boolean NOT NULL DEFAULT true,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_users_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_users_email" UNIQUE ("email"),
        CONSTRAINT "FK_users_departmentId" FOREIGN KEY ("departmentId") REFERENCES "departments"("id") ON DELETE SET NULL
      )`,
      `CREATE TABLE "request_types" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "code" character varying(50) NOT NULL,
        "name" character varying(150) NOT NULL,
        "description" text,
        "isActive" boolean NOT NULL DEFAULT true,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_request_types_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_request_types_code" UNIQUE ("code")
      )`,
      `CREATE TABLE "workflow_templates" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "requestTypeId" uuid NOT NULL,
        "version" integer NOT NULL DEFAULT 1,
        "stages" jsonb NOT NULL,
        "isActive" boolean NOT NULL DEFAULT true,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_workflow_templates_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_workflow_templates_requestTypeId" FOREIGN KEY ("requestTypeId") REFERENCES "request_types"("id") ON DELETE CASCADE
      )`,
      `CREATE TABLE "requests" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "trackingNumber" character varying(50) NOT NULL,
        "requestTypeId" uuid NOT NULL,
        "workflowTemplateId" uuid NOT NULL,
        "applicantId" uuid NOT NULL,
        "status" "requests_status_enum" NOT NULL DEFAULT 'DRAFT',
        "currentStageKey" character varying(50) NOT NULL DEFAULT 'DRAFT',
        "returningOfficerId" uuid,
        "formData" jsonb NOT NULL DEFAULT '{}',
        "totalAmount" numeric(12,2) NOT NULL DEFAULT 0.0,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_requests_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_requests_trackingNumber" UNIQUE ("trackingNumber"),
        CONSTRAINT "FK_requests_requestTypeId" FOREIGN KEY ("requestTypeId") REFERENCES "request_types"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_requests_workflowTemplateId" FOREIGN KEY ("workflowTemplateId") REFERENCES "workflow_templates"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_requests_applicantId" FOREIGN KEY ("applicantId") REFERENCES "users"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_requests_returningOfficerId" FOREIGN KEY ("returningOfficerId") REFERENCES "users"("id") ON DELETE SET NULL
      )`,
      `CREATE TABLE "request_stage_history" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "requestId" uuid NOT NULL,
        "stageKey" character varying(50) NOT NULL,
        "stageName" character varying(100) NOT NULL,
        "requiredRole" "request_stage_history_requiredrole_enum" NOT NULL,
        "stageOrder" integer NOT NULL,
        "actorId" uuid,
        "action" "request_stage_history_action_enum" NOT NULL DEFAULT 'PENDING',
        "comments" text,
        "enteredAt" TIMESTAMP DEFAULT now(),
        "completedAt" TIMESTAMP,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_request_stage_history_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_request_stage_history_requestId" FOREIGN KEY ("requestId") REFERENCES "requests"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_request_stage_history_actorId" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE SET NULL
      )`,
      `CREATE TABLE "audit_events" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "requestId" uuid NOT NULL,
        "actorId" character varying,
        "actorName" character varying(150) NOT NULL,
        "actorRole" character varying(50) NOT NULL,
        "actionType" character varying(50) NOT NULL,
        "previousStatus" character varying(50),
        "newStatus" character varying(50) NOT NULL,
        "fieldDiff" jsonb,
        "comment" text,
        "ipAddress" character varying(45),
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_audit_events_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_audit_events_requestId" FOREIGN KEY ("requestId") REFERENCES "requests"("id") ON DELETE CASCADE
      )`,
      `CREATE TABLE "course_modules" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "code" character varying(20) NOT NULL,
        "name" character varying(200) NOT NULL,
        "prefix" character varying(10) NOT NULL,
        "semester" integer NOT NULL,
        "credits" integer NOT NULL DEFAULT 3,
        "departmentId" uuid,
        "isActive" boolean NOT NULL DEFAULT true,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_course_modules_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_course_modules_code" UNIQUE ("code"),
        CONSTRAINT "FK_course_modules_departmentId" FOREIGN KEY ("departmentId") REFERENCES "departments"("id") ON DELETE SET NULL
      )`,
      `CREATE TABLE "exam_paper_structures" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "courseCode" character varying(50) NOT NULL,
        "courseTitle" character varying(200),
        "academicYear" character varying(50) NOT NULL,
        "semester" character varying(50) NOT NULL,
        "examType" character varying(100) NOT NULL,
        "paperType" character varying(50) NOT NULL DEFAULT 'ESSAY',
        "paperDurationHours" integer NOT NULL DEFAULT 3,
        "totalQuestions" integer NOT NULL DEFAULT 5,
        "totalMcqQuestions" integer NOT NULL DEFAULT 0,
        "totalCandidates" integer NOT NULL DEFAULT 0,
        "essayWeightPercent" numeric(5,2) NOT NULL DEFAULT 100.0,
        "mcqWeightPercent" numeric(5,2) NOT NULL DEFAULT 0.0,
        "registeredById" uuid,
        "registeredByName" character varying(150) NOT NULL,
        "registeredByEmail" character varying(150) NOT NULL,
        "hodProportionDivision" jsonb,
        "structureChangeHistory" jsonb,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_exam_paper_structures_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_exam_paper_structures_registeredById" FOREIGN KEY ("registeredById") REFERENCES "users"("id") ON DELETE SET NULL
      )`,
      `CREATE UNIQUE INDEX "IDX_exam_paper_structures_unique" ON "exam_paper_structures" ("courseCode", "academicYear", "semester", "examType")`,
      `CREATE INDEX "IDX_audit_events_requestId" ON "audit_events" ("requestId")`,
      `CREATE INDEX "IDX_audit_events_createdAt" ON "audit_events" ("createdAt")`,
    ];

    for (const statement of statements) {
      await queryRunner.query(statement);
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    const statements = [
      'DROP TABLE "exam_paper_structures"',
      'DROP TABLE "course_modules"',
      'DROP TABLE "audit_events"',
      'DROP TABLE "request_stage_history"',
      'DROP TABLE "requests"',
      'DROP TABLE "workflow_templates"',
      'DROP TABLE "request_types"',
      'DROP TABLE "users"',
      'DROP TABLE "departments"',
      'DROP TYPE "request_stage_history_action_enum"',
      'DROP TYPE "request_stage_history_requiredrole_enum"',
      'DROP TYPE "requests_status_enum"',
      'DROP TYPE "users_role_enum"',
    ];

    for (const statement of statements) {
      await queryRunner.query(statement);
    }
  }
}
