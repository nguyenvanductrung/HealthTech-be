import {
  Body,
  Controller,
  Delete,
  FileTypeValidator,
  Get,
  HttpException,
  MaxFileSizeValidator,
  Param,
  ParseFilePipe,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';

// ─── Guards & Decorators ──────────────────────────────────────────────────────
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Role } from '../common/enums/role.enum';

// ─── Services ─────────────────────────────────────────────────────────────────
import { FoodService } from './food.service';
import { GeminiService } from './gemini/gemini.service';

// ─── DTOs ─────────────────────────────────────────────────────────────────────
import { CreateFoodDto } from './dto/create-food.dto';
import { UpdateFoodDto } from './dto/update-food.dto';
import { FoodSearchDto } from './dto/food-search.dto';
import { CreateFoodPreferenceDto } from './dto/create-food-preference.dto';
import { UpdateFoodPreferenceDto } from './dto/update-food-preference.dto';
import { CreatePantryFoodDto } from './dto/create-pantry-food.dto';
import { UpdatePantryFoodDto } from './dto/update-pantry-food.dto';
import { AnalyzeFoodImageDto } from './dto/analyze-food-image.dto';
import { AnalyzeMealNameDto } from './dto/analyze-meal-name.dto';
import { ConfirmImageAnalysisDto } from './dto/confirm-image-analysis.dto';

// ─────────────────────────────────────────────────────────────────────────────

@ApiTags('foods')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('foods')
export class FoodController {
  constructor(
    private readonly foodService: FoodService,
    private readonly geminiService: GeminiService,
  ) {}

  // ═══════════════════════════════════════════════════════════════════════════
  // FOOD CRUD
  // ═══════════════════════════════════════════════════════════════════════════

  @Post()
  @UseGuards(RolesGuard)
  @Roles(Role.SystemAdmin)
  @ApiOperation({ summary: 'Tạo thực phẩm mới (Admin only)' })
  async createFood(@Body() dto: CreateFoodDto) {
    try {
      return await this.foodService.createFood(dto);
    } catch (err) {
      if (err instanceof HttpException) throw err;
      throw err;
    }
  }

  @Get()
  @ApiOperation({ summary: 'Lấy danh sách thực phẩm (có phân trang, sort)' })
  async findAll(@Query() dto: FoodSearchDto) {
    try {
      return await this.foodService.findAllFoods(dto);
    } catch (err) {
      if (err instanceof HttpException) throw err;
      throw err;
    }
  }

  @Get('search')
  @ApiOperation({ summary: 'Tìm kiếm thực phẩm — ILIKE name/nameEn/keywords + filter category' })
  async search(@Query() dto: FoodSearchDto) {
    try {
      return await this.foodService.searchFoods(dto);
    } catch (err) {
      if (err instanceof HttpException) throw err;
      throw err;
    }
  }

  @Get('category/:category')
  @ApiOperation({ summary: 'Lấy thực phẩm theo danh mục' })
  async getByCategory(@Param('category') category: string) {
    try {
      return await this.foodService.getFoodsByCategory(category);
    } catch (err) {
      if (err instanceof HttpException) throw err;
      throw err;
    }
  }

  // ── Specific GET routes MUST come before ':id' to avoid route conflict ──────

  // ═══════════════════════════════════════════════════════════════════════════
  // PREFERENCES (prefix 'preferences' trước ':id')
  // ═══════════════════════════════════════════════════════════════════════════

  @Post('preferences')
  @ApiOperation({ summary: 'Tạo hoặc cập nhật sở thích thực phẩm của user' })
  async createPreference(
    @CurrentUser() user: any,
    @Body() dto: CreateFoodPreferenceDto,
  ) {
    try {
      return await this.foodService.createOrUpdatePreference(user.id || user.userId, dto);
    } catch (err) {
      if (err instanceof HttpException) throw err;
      throw err;
    }
  }

  @Get('preferences')
  @ApiOperation({ summary: 'Lấy toàn bộ sở thích thực phẩm của user hiện tại' })
  async getPreferences(@CurrentUser() user: any) {
    try {
      return await this.foodService.getPreferences(user.id || user.userId);
    } catch (err) {
      if (err instanceof HttpException) throw err;
      throw err;
    }
  }

  @Get('preferences/foods')
  @ApiOperation({ summary: 'Lấy danh sách thực phẩm theo loại sở thích (Liked/Disliked/Allergic)' })
  @ApiQuery({ name: 'type', enum: ['Liked', 'Disliked', 'Allergic'], required: true })
  async getFoodsByType(
    @CurrentUser() user: any,
    @Query('type') type: string,
  ) {
    try {
      return await this.foodService.getFoodsByPreferenceType(user.id || user.userId, type);
    } catch (err) {
      if (err instanceof HttpException) throw err;
      throw err;
    }
  }

  @Get('preferences/:foodId')
  @ApiOperation({ summary: 'Lấy sở thích của user đối với 1 thực phẩm cụ thể' })
  async getPreference(
    @CurrentUser() user: any,
    @Param('foodId', ParseIntPipe) foodId: number,
  ) {
    try {
      return await this.foodService.getPreferenceByFoodId(user.id || user.userId, foodId);
    } catch (err) {
      if (err instanceof HttpException) throw err;
      throw err;
    }
  }

  @Patch('preferences/:foodId')
  @ApiOperation({ summary: 'Cập nhật sở thích thực phẩm của user' })
  async updatePreference(
    @CurrentUser() user: any,
    @Param('foodId', ParseIntPipe) foodId: number,
    @Body() dto: UpdateFoodPreferenceDto,
  ) {
    try {
      return await this.foodService.updatePreference(user.id || user.userId, foodId, dto);
    } catch (err) {
      if (err instanceof HttpException) throw err;
      throw err;
    }
  }

  @Delete('preferences/:foodId')
  @ApiOperation({ summary: 'Xóa sở thích thực phẩm của user' })
  async deletePreference(
    @CurrentUser() user: any,
    @Param('foodId', ParseIntPipe) foodId: number,
  ) {
    try {
      return await this.foodService.deletePreference(user.id || user.userId, foodId);
    } catch (err) {
      if (err instanceof HttpException) throw err;
      throw err;
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // PANTRY (prefix 'pantry' trước ':id')
  // ═══════════════════════════════════════════════════════════════════════════

  @Post('pantry')
  @ApiOperation({ summary: 'Thêm thực phẩm vào tủ lạnh cá nhân' })
  async addToPantry(
    @CurrentUser() user: any,
    @Body() dto: CreatePantryFoodDto,
  ) {
    try {
      return await this.foodService.addToPantry(user.id || user.userId, dto);
    } catch (err) {
      if (err instanceof HttpException) throw err;
      throw err;
    }
  }

  @Get('pantry')
  @ApiOperation({ summary: 'Lấy danh sách thực phẩm trong tủ lạnh (có JOIN thông tin food)' })
  async getPantry(@CurrentUser() user: any) {
    try {
      return await this.foodService.getPantry(user.id || user.userId);
    } catch (err) {
      if (err instanceof HttpException) throw err;
      throw err;
    }
  }

  @Get('pantry/:id')
  @ApiOperation({ summary: 'Lấy chi tiết 1 item trong tủ lạnh' })
  async getPantryItem(
    @CurrentUser() user: any,
    @Param('id', ParseIntPipe) id: number,
  ) {
    try {
      return await this.foodService.getPantryItemById(user.id || user.userId, id);
    } catch (err) {
      if (err instanceof HttpException) throw err;
      throw err;
    }
  }

  @Patch('pantry/:id')
  @ApiOperation({ summary: 'Cập nhật số lượng/đơn vị thực phẩm trong tủ lạnh' })
  async updatePantryItem(
    @CurrentUser() user: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdatePantryFoodDto,
  ) {
    try {
      return await this.foodService.updatePantryItem(user.id || user.userId, id, dto);
    } catch (err) {
      if (err instanceof HttpException) throw err;
      throw err;
    }
  }

  @Delete('pantry/:id')
  @ApiOperation({ summary: 'Xóa thực phẩm khỏi tủ lạnh cá nhân' })
  async removeFromPantry(
    @CurrentUser() user: any,
    @Param('id', ParseIntPipe) id: number,
  ) {
    try {
      return await this.foodService.removeFromPantry(user.id || user.userId, id);
    } catch (err) {
      if (err instanceof HttpException) throw err;
      throw err;
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // IMAGE ANALYSIS (prefix 'image' trước ':id')
  // ═══════════════════════════════════════════════════════════════════════════

  @Post('image/analyze')
  @UseInterceptors(FileInterceptor('image'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Upload ảnh thực phẩm → Gemini AI nhận diện nguyên liệu tự động',
  })
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        image: { type: 'string', format: 'binary' },
        notes: { type: 'string', description: 'Ghi chú thêm (không bắt buộc)' },
      },
      required: ['image'],
    },
  })
  async analyzeImage(
    @CurrentUser() user: any,
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: 10 * 1024 * 1024 }), // 10MB
          new FileTypeValidator({ fileType: /image\/(jpeg|png|webp)/ }),
        ],
      }),
    )
    file: Express.Multer.File,
    @Body() _dto: AnalyzeFoodImageDto,
  ) {
    try {
      return await this.geminiService.processImageUpload(file, user.id || user.userId);
    } catch (err) {
      if (err instanceof HttpException) throw err;
      throw err;
    }
  }

  @Post('image/confirm/:id')
  @ApiOperation({
    summary: 'Xác nhận kết quả AI → tự động thêm nguyên liệu vào tủ lạnh',
  })
  async confirmAnalysis(
    @CurrentUser() user: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ConfirmImageAnalysisDto,
  ) {
    try {
      return await this.foodService.confirmAnalysis(
        id,
        user.id || user.userId,
        dto.confirmedIngredients,
      );
    } catch (err) {
      if (err instanceof HttpException) throw err;
      throw err;
    }
  }

  @Get('image/history')
  @ApiOperation({ summary: 'Lịch sử phân tích ảnh của user (có phân trang)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  async getAnalysisHistory(
    @CurrentUser() user: any,
    @Query('page') page = 1,
    @Query('limit') limit = 10,
  ) {
    try {
      return await this.foodService.getAnalysisHistory(
        user.id || user.userId,
        Number(page),
        Number(limit),
      );
    } catch (err) {
      if (err instanceof HttpException) throw err;
      throw err;
    }
  }

  @Delete('image/:id')
  @ApiOperation({ summary: 'Xóa 1 bản ghi phân tích ảnh' })
  async deleteAnalysis(
    @CurrentUser() user: any,
    @Param('id', ParseIntPipe) id: number,
  ) {
    try {
      return await this.foodService.deleteAnalysis(id, user.id || user.userId);
    } catch (err) {
      if (err instanceof HttpException) throw err;
      throw err;
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // MEAL NAME ANALYSIS (prefix 'meal' trước ':id')
  // ═══════════════════════════════════════════════════════════════════════════

  @Post('meal/analyze')
  @ApiOperation({
    summary: 'Nhập tên món ăn → AI liệt kê nguyên liệu cần có (+ gợi ý matchedFoodId)',
  })
  async analyzeMeal(
    @CurrentUser() user: any,
    @Body() dto: AnalyzeMealNameDto,
  ) {
    try {
      // 1. Gọi Gemini phân tích tên món
      const result = await this.geminiService.analyzeMealIngredients(
        dto.mealName,
        dto.notes,
      );

      // 2. Fuzzy match để gán matchedFoodId → FE dùng cho confirm modal
      const names = result.ingredients.map((ing) => ing.name);
      const matchMap = await this.foodService.fuzzyMatchFoods(names);

      const enrichedIngredients = result.ingredients.map((ing) => ({
        ...ing,
        matchedFoodId: matchMap.get(ing.name)?.id ?? null,
      }));

      return { ...result, ingredients: enrichedIngredients };
    } catch (err) {
      if (err instanceof HttpException) throw err;
      throw err;
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // FOOD CRUD — ':id' routes cuối cùng để tránh conflict
  // ═══════════════════════════════════════════════════════════════════════════

  @Get(':id')
  @ApiOperation({ summary: 'Lấy chi tiết 1 thực phẩm theo ID' })
  async findOne(@Param('id', ParseIntPipe) id: number) {
    try {
      return await this.foodService.findFoodById(id);
    } catch (err) {
      if (err instanceof HttpException) throw err;
      throw err;
    }
  }

  @Patch(':id')
  @UseGuards(RolesGuard)
  @Roles(Role.SystemAdmin)
  @ApiOperation({ summary: 'Cập nhật thông tin thực phẩm (Admin only)' })
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateFoodDto,
  ) {
    try {
      return await this.foodService.updateFood(id, dto);
    } catch (err) {
      if (err instanceof HttpException) throw err;
      throw err;
    }
  }

  @Delete(':id')
  @UseGuards(RolesGuard)
  @Roles(Role.SystemAdmin)
  @ApiOperation({ summary: 'Xóa mềm thực phẩm — set isDeleted=true (Admin only)' })
  async remove(@Param('id', ParseIntPipe) id: number) {
    try {
      return await this.foodService.softDeleteFood(id);
    } catch (err) {
      if (err instanceof HttpException) throw err;
      throw err;
    }
  }
}
