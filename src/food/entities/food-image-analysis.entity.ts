import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

// ─── Enum & Types ──────────────────────────────────────────────────────────────

export enum FoodImageAnalysisStatus {
  PENDING = 'pending',
  CONFIRMED = 'confirmed',
  REJECTED = 'rejected',
}

export interface DetectedIngredient {
  name: string;
  nameEn: string;
  estimatedQuantity: number;
  unit: string;
  confidence: number;
  category: string;
  matchedFoodId?: number;
}

// ─── Entity ───────────────────────────────────────────────────────────────────

@Entity('food_image_analyses')
export class FoodImageAnalysisEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  userId: number;

  @Column('text')
  imageUrl: string;

  @Column({ type: 'jsonb', nullable: true })
  rawAiResponse: object;

  @Column({ type: 'jsonb', default: '[]' })
  detectedIngredients: DetectedIngredient[];

  @Column({ type: 'jsonb', nullable: true })
  confirmedIngredients: any[];

  @Column({ type: 'varchar', default: 'pending' })
  status: FoodImageAnalysisStatus;

  @Column({ nullable: true })
  errorMessage: string;

  @Column({ nullable: true })
  processingTimeMs: number;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}

// Compatibility Alias
export { FoodImageAnalysisEntity as FoodImageAnalysis };
