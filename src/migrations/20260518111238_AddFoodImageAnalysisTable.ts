import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddFoodImageAnalysisTable20260518111238
  implements MigrationInterface
{
  public async up(queryRunner: QueryRunner): Promise<void> {
    // ── 1. Tạo bảng food_image_analyses ─────────────────────────────────────
    await queryRunner.query(`
      CREATE TABLE "food_image_analyses" (
        "id"                    SERIAL PRIMARY KEY,
        "userId"                INTEGER NOT NULL,
        "imageUrl"              TEXT NOT NULL,
        "rawAiResponse"         JSONB,
        "detectedIngredients"   JSONB NOT NULL DEFAULT '[]',
        "confirmedIngredients"  JSONB,
        "status"                VARCHAR(20) NOT NULL DEFAULT 'pending',
        "errorMessage"          VARCHAR(255),
        "processingTimeMs"      INTEGER,
        "createdAt"             TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt"             TIMESTAMP NOT NULL DEFAULT now()
      )
    `);

    // ── 2. Tạo index trên cột userId ─────────────────────────────────────────
    await queryRunner.query(`
      CREATE INDEX "idx_food_image_analyses_userId"
        ON "food_image_analyses" ("userId")
    `);

    // ── 3. Xóa cột barcode khỏi bảng foods (nếu tồn tại) ────────────────────
    await queryRunner.query(`
      ALTER TABLE "foods" DROP COLUMN IF EXISTS "barcode"
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // ── 1. Khôi phục cột barcode vào bảng foods ──────────────────────────────
    await queryRunner.query(`
      ALTER TABLE "foods" ADD COLUMN "barcode" VARCHAR(255)
    `);

    // ── 2. Xóa bảng food_image_analyses ─────────────────────────────────────
    await queryRunner.query(`
      DROP TABLE IF EXISTS "food_image_analyses"
    `);
  }
}
