import { IsEnum, IsInt, IsOptional, IsString } from 'class-validator';

export enum FoodPreferenceType {
  LIKED = 'Liked',
  DISLIKED = 'Disliked',
  ALLERGIC = 'Allergic',
}

export class CreateFoodPreferenceDto {
  @IsInt()
  foodId!: number;

  @IsEnum(FoodPreferenceType)
  type!: FoodPreferenceType;

  @IsOptional()
  @IsString()
  notes?: string;
}
