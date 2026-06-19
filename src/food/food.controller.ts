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
  ExecutionContext,
  CanActivate,
  Injectable,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

// ─── Guards & Decorators ──────────────────────────────────────────────────────
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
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

// ─── Local Guard: AdminGuard ──────────────────────────────────────────────────

@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const user = request.user;
    if (!user) return false;
    
    if (Array.isArray(user.role)) {
      return user.role.includes(Role.SystemAdmin);
    }
    return user.role === Role.SystemAdmin;
  }
}

// ─────────────────────────────────────────────────────────────────────────────

@Controller('foods')
@UseGuards(JwtAuthGuard)
@ApiTags('foods')
@ApiBearerAuth()
export class FoodController {
  constructor(
    private readonly foodService: FoodService,
    private readonly geminiService: GeminiService,
  ) {}

  // ═══════════════════════════════════════════════════════════════════════════
  // FOOD CRUD
  // ═══════════════════════════════════════════════════════════════════════════

  @Post()
  @UseGuards(AdminGuard)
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
  @ApiOperation({ summary: 'Tìm kiếm thực phẩm fuzzy và filter' })
  async search(@Query() dto: FoodSearchDto) {
    try {
      const isForceAI = dto.forceAI === true || dto.forceAI === 'true';
      if (isForceAI && dto.query) {
        const aiFoodData = await this.geminiService.generateFoodFromAI(dto.query);
        if (aiFoodData) {
          let food = await this.foodService.findFoodByName(aiFoodData.name);
          if (!food) {
            food = await this.foodService.createFood(aiFoodData);
          }
          return {
            data: [food],
            total: 1,
          };
        }
      }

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

  // Specific GET routes are defined before the dynamic ':id' parameter to avoid conflicts.

  // ═══════════════════════════════════════════════════════════════════════════
  // PREFERENCES
  // ═══════════════════════════════════════════════════════════════════════════

  @Post('preferences')
  @ApiOperation({ summary: 'Tạo hoặc cập nhật sở thích thực phẩm của user' })
  async createPreference(
    @CurrentUser() user: any,
    @Body() dto: CreateFoodPreferenceDto,
  ) {
    try {
      const userId = user.id || user.userId;
      return await this.foodService.createOrUpdatePreference(userId, dto);
    } catch (err) {
      if (err instanceof HttpException) throw err;
      throw err;
    }
  }

  @Get('preferences')
  @ApiOperation({ summary: 'Lấy toàn bộ sở thích thực phẩm của user hiện tại' })
  async getPreferences(@CurrentUser() user: any) {
    try {
      const userId = user.id || user.userId;
      return await this.foodService.getPreferences(userId);
    } catch (err) {
      if (err instanceof HttpException) throw err;
      throw err;
    }
  }

  @Get('preferences/foods')
  @ApiOperation({ summary: 'Lấy danh sách thực phẩm theo loại sở thích' })
  async getFoodsByType(
    @CurrentUser() user: any,
    @Query('type') type: string,
  ) {
    try {
      const userId = user.id || user.userId;
      return await this.foodService.getFoodsByPreferenceType(userId, type);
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
      const userId = user.id || user.userId;
      return await this.foodService.getPreferenceByFoodId(userId, foodId);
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
      const userId = user.id || user.userId;
      return await this.foodService.updatePreference(userId, foodId, dto);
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
      const userId = user.id || user.userId;
      return await this.foodService.deletePreference(userId, foodId);
    } catch (err) {
      if (err instanceof HttpException) throw err;
      throw err;
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // PANTRY
  // ═══════════════════════════════════════════════════════════════════════════

  @Post('pantry')
  @ApiOperation({ summary: 'Thêm thực phẩm vào tủ lạnh cá nhân' })
  async addToPantry(
    @CurrentUser() user: any,
    @Body() dto: CreatePantryFoodDto,
  ) {
    try {
      const userId = user.id || user.userId;
      return await this.foodService.addToPantry(userId, dto);
    } catch (err) {
      if (err instanceof HttpException) throw err;
      throw err;
    }
  }

  @Get('pantry')
  @ApiOperation({ summary: 'Lấy danh sách thực phẩm trong tủ lạnh' })
  async getPantry(@CurrentUser() user: any) {
    try {
      const userId = user.id || user.userId;
      return await this.foodService.getPantry(userId);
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
      const userId = user.id || user.userId;
      return await this.foodService.getPantryItemById(userId, id);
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
      const userId = user.id || user.userId;
      return await this.foodService.updatePantryItem(userId, id, dto);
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
      const userId = user.id || user.userId;
      return await this.foodService.removeFromPantry(userId, id);
    } catch (err) {
      if (err instanceof HttpException) throw err;
      throw err;
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // IMAGE ANALYSIS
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
      const userId = user.id || user.userId;
      return await this.geminiService.processImageUpload(file, userId);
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
      const userId = user.id || user.userId;
      return await this.foodService.confirmAnalysis(
        id,
        userId,
        dto.confirmedIngredients,
      );
    } catch (err) {
      if (err instanceof HttpException) throw err;
      throw err;
    }
  }

  @Get('image/history')
  @ApiOperation({ summary: 'Lịch sử phân tích ảnh của user (có phân trang)' })
  async getAnalysisHistory(
    @CurrentUser() user: any,
    @Query('page') page = 1,
    @Query('limit') limit = 10,
  ) {
    try {
      const userId = user.id || user.userId;
      return await this.foodService.getAnalysisHistory(
        userId,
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
      const userId = user.id || user.userId;
      return await this.foodService.deleteAnalysis(id, userId);
    } catch (err) {
      if (err instanceof HttpException) throw err;
      throw err;
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // MEAL NAME ANALYSIS
  // ═══════════════════════════════════════════════════════════════════════════

  @Post('meal/analyze')
  @ApiOperation({
    summary: 'Nhập tên món ăn → AI liệt kê nguyên liệu cần có',
  })
  async analyzeMeal(
    @CurrentUser() user: any,
    @Body() dto: AnalyzeMealNameDto,
  ) {
    try {
      // 1. Gọi geminiService.analyzeMealIngredients
      const result = await this.geminiService.analyzeMealIngredients(
        dto.mealName,
        dto.notes,
      );

      // 2. Fuzzy match để gán matchedFoodId
      const names = result.ingredients.map((ing) => ing.name);
      const matchMap = await this.foodService.fuzzyMatchFoods(names);

      const enrichedIngredients = result.ingredients.map((ing) => ({
        ...ing,
        matchedFoodId: matchMap.get(ing.name)?.id ?? null,
      }));

      // 3. Return kết quả để FE hiển thị confirm modal
      return { ...result, ingredients: enrichedIngredients };
    } catch (err) {
      if (err instanceof HttpException) throw err;
      throw err;
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // FOOD DYNAMIC ID ROUTES (Placed at the end of the controller)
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
  @UseGuards(AdminGuard)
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
  @UseGuards(AdminGuard)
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
