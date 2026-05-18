import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Food } from './food.entity';

/** Tủ lạnh cá nhân — bảng available_foods */
@Entity('available_foods')
@Index(['userId', 'foodId'])
export class PantryFood {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  userId: number;

  @Column()
  foodId: number;

  @Column({ type: 'float', default: 0 })
  quantity: number;

  @Column({ type: 'varchar', default: 'g' })
  unit: string;

  @Column({ type: 'text', nullable: true })
  notes: string;

  @ManyToOne(() => Food, { onDelete: 'CASCADE', eager: false })
  @JoinColumn({ name: 'foodId' })
  food: Food;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
