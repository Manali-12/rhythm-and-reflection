import { Body, Controller, Delete, Get, Module, Param, Patch, Post, Query } from '@nestjs/common';
import { IsEnum, IsInt, IsOptional, IsString } from 'class-validator';
import { BookStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service.js';
import { workspaceId } from '../../database/workspace-context.js';

class CreateBookDto {
  @IsString() title!: string;
  @IsOptional() @IsString() author?: string;
  @IsOptional() @IsEnum(BookStatus) status?: BookStatus;
}
class UpdateBookDto {
  @IsOptional() @IsString() title?: string;
  @IsOptional() @IsString() author?: string;
  @IsOptional() @IsEnum(BookStatus) status?: BookStatus;
  @IsOptional() @IsInt() progressCurrent?: number;
  @IsOptional() @IsInt() progressTotal?: number;
  @IsOptional() @IsString() notes?: string;
}

@Controller('books')
class BooksController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  list(@Query('status') status?: BookStatus) {
    return this.prisma.book.findMany({
      where: { workspaceId: workspaceId(), ...(status ? { status } : {}) },
      orderBy: { createdAt: 'desc' },
    });
  }

  @Post()
  create(@Body() dto: CreateBookDto) {
    return this.prisma.book.create({
      data: {
        workspaceId: workspaceId(),
        title: dto.title,
        author: dto.author ?? '',
        status: dto.status ?? BookStatus.TO_READ,
      },
    });
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateBookDto) {
    return this.prisma.book.update({ where: { id }, data: dto });
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.prisma.book.delete({ where: { id } });
  }
}

@Module({ controllers: [BooksController] })
export class BooksModule {}
