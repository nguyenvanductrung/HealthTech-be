import {
  IsArray,
  IsBoolean,
  IsNumber,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

// ─── Nested: ServingSizeDto ──────────────────────────────────────────────────

export class ServingSizeDto {
  @IsNumber()
  size: number;

  @IsString()
  unit: string;

  @IsString()
  description: string;
}

// ─── Nested: MicronutrientsDto ───────────────────────────────────────────────

export class MicronutrientsDto {
  @IsOptional() @IsNumber() vitaminA?: number;
  @IsOptional() @IsNumber() vitaminC?: number;
  @IsOptional() @IsNumber() vitaminD?: number;
  @IsOptional() @IsNumber() vitaminE?: number;
  @IsOptional() @IsNumber() vitaminK?: number;
  @IsOptional() @IsNumber() vitaminB1?: number;
  @IsOptional() @IsNumber() vitaminB2?: number;
  @IsOptional() @IsNumber() vitaminB3?: number;
  @IsOptional() @IsNumber() vitaminB6?: number;
  @IsOptional() @IsNumber() vitaminB12?: number;
  @IsOptional() @IsNumber() folate?: number;
  @IsOptional() @IsNumber() calcium?: number;
  @IsOptional() @IsNumber() iron?: number;
  @IsOptional() @IsNumber() magnesium?: number;
  @IsOptional() @IsNumber() phosphorus?: number;
  @IsOptional() @IsNumber() potassium?: number;
  @IsOptional() @IsNumber() zinc?: number;
  @IsOptional() @IsNumber() copper?: number;
  @IsOptional() @IsNumber() manganese?: number;
  @IsOptional() @IsNumber() selenium?: number;
}

// ─── Main DTO ────────────────────────────────────────────────────────────────

export class CreateFoodDto {
  @IsString()
  name: string;

  @IsString()
  nameEn: string;

  @IsArray()
  @IsString({ each: true })
  categories: string[];

  @IsOptional()
  @IsString()
  brand?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ServingSizeDto)
  servingSizes: ServingSizeDto[];

  @IsNumber()
  servingSize: number;

  @IsNumber()
  calories: number;

  @IsNumber()
  protein: number;

  @IsNumber()
  carbs: number;

  @IsNumber()
  fat: number;

  @IsOptional()
  @IsNumber()
  fiber?: number;

  @IsOptional()
  @IsNumber()
  sugar?: number;

  @IsOptional()
  @IsNumber()
  sodium?: number;

  @IsOptional()
  @ValidateNested()
  @Type(() => MicronutrientsDto)
  micronutrients?: MicronutrientsDto;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  allergens?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  cookingMethods?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  keywords?: string[];

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  imageUrl?: string;

  @IsOptional()
  @IsBoolean()
  isVerified?: boolean;
}
