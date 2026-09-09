import { MigrationInterface, QueryRunner } from 'typeorm';

export class AssistantRequests1788919000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE IF NOT EXISTS "assistant_requests" (
      "userId" integer NOT NULL, "requestId" uuid NOT NULL,
      "payloadHash" varchar NOT NULL, "result" jsonb NOT NULL,
      "createdAt" timestamptz NOT NULL DEFAULT now(), PRIMARY KEY ("userId", "requestId"))`);
  }
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "assistant_requests"');
  }
}
