import { IsInt, IsNumber, IsOptional, IsString, Min } from 'class-validator';

export class CreatePantryFoodDto {
  @IsInt()
  foodId!: number;

  @IsNumber()
  @Min(0)
  quantity!: number;

  @IsString()
  unit!: string;

  @IsOptional()
  @IsString()
  notes?: string;
}
