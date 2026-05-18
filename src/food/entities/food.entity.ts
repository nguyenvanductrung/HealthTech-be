import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
} from 'typeorm';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface ServingSize {
  size: number;
  unit: string;
  description: string;
}

// ─── Entity ───────────────────────────────────────────────────────────────────

@Entity('foods')
export class Food {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar' })
  name: string;

  @Column({ type: 'varchar', nullable: true })
  nameEn: string;

  @Column({ type: 'text', array: true, default: '{}' })
  categories: string[];

  @Column({ type: 'varchar', nullable: true })
  brand: string;

  /** Multiple serving size options stored as JSONB array */
  @Column({ type: 'jsonb', default: '[]' })
  servingSizes: ServingSize[];

  @Column({ type: 'float', default: 100 })
  servingSize: number;

  @Column({ type: 'varchar', default: 'g' })
  servingUnit: string;

  // ── Macronutrients ──────────────────────────────────────────────────────────

  @Column({ type: 'float', default: 0 })
  calories: number;

  @Column({ type: 'float', default: 0 })
  protein: number;

  @Column({ type: 'float', default: 0 })
  carbs: number;

  @Column({ type: 'float', default: 0 })
  fat: number;

  @Column({ type: 'float', nullable: true })
  fiber: number;

  @Column({ type: 'float', nullable: true })
  sugar: number;

  @Column({ type: 'float', nullable: true })
  sodium: number;

  // ── Micronutrients (stored as JSONB) ────────────────────────────────────────

  @Column({ type: 'jsonb', nullable: true })
  micronutrients: {
    vitaminA?: number;
    vitaminC?: number;
    vitaminD?: number;
    vitaminE?: number;
    vitaminK?: number;
    vitaminB1?: number;
    vitaminB2?: number;
    vitaminB3?: number;
    vitaminB6?: number;
    vitaminB12?: number;
    folate?: number;
    calcium?: number;
    iron?: number;
    magnesium?: number;
    phosphorus?: number;
    potassium?: number;
    zinc?: number;
    copper?: number;
    manganese?: number;
    selenium?: number;
  };

  // ── Meta ────────────────────────────────────────────────────────────────────

  @Column({ type: 'text', array: true, default: '{}' })
  allergens: string[];

  @Column({ type: 'text', array: true, default: '{}' })
  cookingMethods: string[];

  @Column({ type: 'text', array: true, default: '{}' })
  keywords: string[];

  @Column({ type: 'text', nullable: true })
  description: string;

  @Column({ type: 'varchar', nullable: true })
  imageUrl: string;

  @Column({ type: 'boolean', default: false })
  isVerified: boolean;

  @Column({ type: 'boolean', default: false })
  isDeleted: boolean;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
