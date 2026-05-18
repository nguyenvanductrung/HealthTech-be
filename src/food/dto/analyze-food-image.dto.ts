import { IsOptional, IsString } from 'class-validator';

export class AnalyzeFoodImageDto {
  @IsOptional()
  @IsString()
  notes?: string;
}
