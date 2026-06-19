import {
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class AnalyzeMealNameDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  mealName!: string;

  @IsOptional()
  @IsString()
  notes?: string;
}
