import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

// Kept separately from chat history so clearing a conversation cannot repeat a write.
@Entity('assistant_requests')
export class AssistantRequest {
  @PrimaryColumn('int') userId: number;
  @PrimaryColumn('uuid') requestId: string;
  @Column() payloadHash: string;
  @Column('jsonb') result: Record<string, any>;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}
