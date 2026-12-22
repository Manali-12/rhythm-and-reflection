import { IsArray, IsBoolean, IsEnum, IsNumber, IsOptional, IsString, ValidateIf } from 'class-validator';
import { HabitType } from '@prisma/client';

export class CreateHabitDto {
  @IsString()
  name!: string;

  @IsEnum(HabitType)
  type!: HabitType;

  @IsOptional()
  @IsNumber()
  targetValue?: number;

  @IsOptional()
  @IsString()
  unit?: string;

  @IsOptional()
  @IsArray()
  scheduleDays?: number[];

  @IsOptional()
  @IsString()
  color?: string;
}

export class UpdateHabitDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsEnum(HabitType) type?: HabitType;
  @IsOptional() @IsNumber() targetValue?: number;
  @IsOptional() @IsString() unit?: string;
  @IsOptional() @IsArray() scheduleDays?: number[];
  @IsOptional() @IsString() color?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsNumber() sortOrder?: number;
}

export class UpsertHabitLogDto {
  // Send null to clear a logged value; omit the field to leave it untouched.
  @IsOptional()
  @ValidateIf((_o, value) => value !== null)
  @IsNumber()
  valueNumeric?: number | null;

  @IsOptional()
  @IsBoolean()
  isDone?: boolean;

  @IsOptional()
  @IsString()
  note?: string;
}
