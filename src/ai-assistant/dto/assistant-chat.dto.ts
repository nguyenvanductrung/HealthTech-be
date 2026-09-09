import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';

export class AssistantChatDto {
  @IsString() @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @MinLength(1) @MaxLength(2000)
  message: string;

  @IsUUID('4') requestId: string;
  @IsOptional() @IsIn(['general', 'water', 'profile']) context?: string;
  @IsOptional() @IsUUID('4') confirmationId?: string;
  @IsOptional() @IsIn(['confirm', 'cancel']) decision?: 'confirm' | 'cancel';
}

export class AssistantHistoryQuery {
  @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 50;
  @Type(() => Number) @IsInt() @Min(0) @Max(100000) offset = 0;
}

export class AssistantQuestionDto {
  @IsString() @Matches(/\S/) @MaxLength(2000) question: string;
  @IsOptional() @IsIn(['general', 'water', 'profile']) context?: string;
}
