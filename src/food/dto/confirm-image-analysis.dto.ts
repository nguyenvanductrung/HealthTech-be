import {
  IsArray,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

// ─── Nested: ConfirmedIngredientDto ─────────────────────────────────────────

export class ConfirmedIngredientDto {
  @IsOptional()
  @IsInt()
  foodId?: number;

  @IsString()
  name: string;

  @IsNumber()
  @Min(0)
  quantity: number;

  @IsString()
  unit: string;
}

// ─── Main DTO ────────────────────────────────────────────────────────────────

export class ConfirmImageAnalysisDto {
  @IsInt()
  analysisId: number;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ConfirmedIngredientDto)
  confirmedIngredients: ConfirmedIngredientDto[];
}
