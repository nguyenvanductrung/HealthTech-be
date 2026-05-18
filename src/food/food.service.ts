import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

// ─── Entities ─────────────────────────────────────────────────────────────────
import { Food } from './entities/food.entity';
import { UserFoodPreference } from './entities/user-food-preference.entity';
import { PantryFood } from './entities/pantry-food.entity';
import {
  FoodImageAnalysis,
  FoodImageAnalysisStatus,
} from './entities/food-image-analysis.entity';

// ─── DTOs ─────────────────────────────────────────────────────────────────────
import { CreateFoodDto } from './dto/create-food.dto';
import { UpdateFoodDto } from './dto/update-food.dto';
import { FoodSearchDto } from './dto/food-search.dto';
import { CreateFoodPreferenceDto } from './dto/create-food-preference.dto';
import { UpdateFoodPreferenceDto } from './dto/update-food-preference.dto';
import { CreatePantryFoodDto } from './dto/create-pantry-food.dto';
import { UpdatePantryFoodDto } from './dto/update-pantry-food.dto';

// ─────────────────────────────────────────────────────────────────────────────

@Injectable()
export class FoodService {
  private readonly logger = new Logger(FoodService.name);

  constructor(
    @InjectRepository(Food)
    private readonly foodRepo: Repository<Food>,

    @InjectRepository(UserFoodPreference)
    private readonly preferenceRepo: Repository<UserFoodPreference>,

    @InjectRepository(PantryFood)
    private readonly pantryRepo: Repository<PantryFood>,

    @InjectRepository(FoodImageAnalysis)
    private readonly analysisRepo: Repository<FoodImageAnalysis>,
  ) {}

  // ═══════════════════════════════════════════════════════════════════════════
  // FOOD CRUD
  // ═══════════════════════════════════════════════════════════════════════════

  async createFood(dto: CreateFoodDto): Promise<Food> {
    const food = this.foodRepo.create(dto as Partial<Food>);
    return this.foodRepo.save(food);
  }

  async findAllFoods(dto: FoodSearchDto): Promise<{
    data: Food[];
    total: number;
    page: number;
    limit: number;
  }> {
    const { page = 1, limit = 20, sortBy = 'name', sortOrder = 'ASC' } = dto;

    const [data, total] = await this.foodRepo.findAndCount({
      where: { isDeleted: false },
      order: { [sortBy]: sortOrder },
      skip: (page - 1) * limit,
      take: limit,
    });

    return { data, total, page, limit };
  }

  async findFoodById(id: number): Promise<Food> {
    const food = await this.foodRepo.findOne({
      where: { id, isDeleted: false },
    });
    if (!food) {
      throw new NotFoundException(`Không tìm thấy thực phẩm với ID: ${id}`);
    }
    return food;
  }

  async updateFood(id: number, dto: UpdateFoodDto): Promise<Food> {
    const food = await this.findFoodById(id);
    Object.assign(food, dto);
    return this.foodRepo.save(food);
  }

  async softDeleteFood(id: number): Promise<void> {
    const food = await this.findFoodById(id);
    food.isDeleted = true;
    await this.foodRepo.save(food);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // SEARCH
  // ═══════════════════════════════════════════════════════════════════════════

  async searchFoods(
    dto: FoodSearchDto,
  ): Promise<{ data: Food[]; total: number }> {
    const {
      query,
      category,
      sortBy = 'name',
      sortOrder = 'ASC',
      page = 1,
      limit = 20,
    } = dto;

    const qb = this.foodRepo
      .createQueryBuilder('food')
      .where('food.isDeleted = :isDeleted', { isDeleted: false });

    // Full-text search trên name, nameEn và keywords array
    if (query) {
      qb.andWhere(
        `(
          food.name    ILIKE :q
          OR food.nameEn ILIKE :q
          OR :rawQuery = ANY(food.keywords)
        )`,
        { q: `%${query}%`, rawQuery: query },
      );
    }

    // Filter theo category (array overlap với ANY)
    if (category) {
      qb.andWhere(':category = ANY(food.categories)', { category });
    }

    qb.orderBy(`food.${sortBy}`, sortOrder)
      .skip((page - 1) * limit)
      .take(limit);

    const [data, total] = await qb.getManyAndCount();
    return { data, total };
  }

  async getFoodsByCategory(category: string): Promise<Food[]> {
    return this.foodRepo
      .createQueryBuilder('food')
      .where('food.isDeleted = :isDeleted', { isDeleted: false })
      .andWhere(':category = ANY(food.categories)', { category })
      .orderBy('food.name', 'ASC')
      .getMany();
  }

  /**
   * Fuzzy-match danh sách tên thực phẩm tiếng Việt.
   * Input : ['cà chua', 'hành tây', 'thịt bò']
   * Output: Map { 'cà chua' => Food, 'hành tây' => Food, 'thịt bò' => null }
   */
  async fuzzyMatchFoods(names: string[]): Promise<Map<string, Food | null>> {
    const result = new Map<string, Food | null>();

    await Promise.all(
      names.map(async (name) => {
        const food = await this.foodRepo
          .createQueryBuilder('food')
          .where('food.isDeleted = :isDeleted', { isDeleted: false })
          .andWhere(
            '(food.name ILIKE :q OR food.nameEn ILIKE :q)',
            { q: `%${name}%` },
          )
          .orderBy('food.name', 'ASC')
          .getOne();

        result.set(name, food ?? null);
      }),
    );

    return result;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // PREFERENCES
  // ═══════════════════════════════════════════════════════════════════════════

  async createOrUpdatePreference(
    userId: number,
    dto: CreateFoodPreferenceDto,
  ): Promise<UserFoodPreference> {
    // Upsert: nếu đã tồn tại thì update, chưa có thì tạo mới
    const existing = await this.preferenceRepo.findOne({
      where: { userId, foodId: dto.foodId },
    });

    if (existing) {
      Object.assign(existing, dto);
      return this.preferenceRepo.save(existing);
    }

    const preference = this.preferenceRepo.create({ userId, ...dto });
    return this.preferenceRepo.save(preference);
  }

  async getPreferences(userId: number): Promise<UserFoodPreference[]> {
    return this.preferenceRepo.find({
      where: { userId, isActive: true },
      relations: ['food'],
      order: { updatedAt: 'DESC' },
    });
  }

  async getPreferenceByFoodId(
    userId: number,
    foodId: number,
  ): Promise<UserFoodPreference | null> {
    return this.preferenceRepo.findOne({
      where: { userId, foodId },
      relations: ['food'],
    });
  }

  async updatePreference(
    userId: number,
    foodId: number,
    dto: UpdateFoodPreferenceDto,
  ): Promise<UserFoodPreference> {
    const pref = await this.preferenceRepo.findOne({
      where: { userId, foodId },
    });
    if (!pref) {
      throw new NotFoundException(`Không tìm thấy sở thích cho foodId: ${foodId}`);
    }
    Object.assign(pref, dto);
    return this.preferenceRepo.save(pref);
  }

  async deletePreference(userId: number, foodId: number): Promise<void> {
    const pref = await this.preferenceRepo.findOne({
      where: { userId, foodId },
    });
    if (!pref) {
      throw new NotFoundException(`Không tìm thấy sở thích cho foodId: ${foodId}`);
    }
    await this.preferenceRepo.remove(pref);
  }

  async getFoodsByPreferenceType(
    userId: number,
    type: string,
  ): Promise<Food[]> {
    const prefs = await this.preferenceRepo.find({
      where: { userId, type, isActive: true },
      relations: ['food'],
    });
    return prefs.map((p) => p.food).filter(Boolean);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // PANTRY
  // ═══════════════════════════════════════════════════════════════════════════

  async addToPantry(
    userId: number,
    dto: CreatePantryFoodDto,
  ): Promise<PantryFood> {
    // Kiểm tra thực phẩm tồn tại trước khi thêm
    await this.findFoodById(dto.foodId);

    const item = this.pantryRepo.create({ userId, ...dto });
    return this.pantryRepo.save(item);
  }

  async getPantry(userId: number): Promise<(PantryFood & { food: Food })[]> {
    const items = await this.pantryRepo
      .createQueryBuilder('pantry')
      .leftJoinAndSelect('pantry.food', 'food')
      .where('pantry.userId = :userId', { userId })
      .andWhere('food.isDeleted = :isDeleted', { isDeleted: false })
      .orderBy('pantry.createdAt', 'DESC')
      .getMany();

    return items as (PantryFood & { food: Food })[];
  }

  async getPantryItemById(userId: number, id: number): Promise<PantryFood> {
    const item = await this.pantryRepo.findOne({
      where: { id, userId },
      relations: ['food'],
    });
    if (!item) {
      throw new NotFoundException(`Không tìm thấy pantry item với ID: ${id}`);
    }
    return item;
  }

  async updatePantryItem(
    userId: number,
    id: number,
    dto: UpdatePantryFoodDto,
  ): Promise<PantryFood> {
    const item = await this.getPantryItemById(userId, id);
    Object.assign(item, dto);
    return this.pantryRepo.save(item);
  }

  async removeFromPantry(userId: number, id: number): Promise<void> {
    const item = await this.getPantryItemById(userId, id);
    await this.pantryRepo.remove(item);
  }

  /**
   * Thêm nhiều món vào tủ lạnh cùng lúc (dùng trong flow confirm AI).
   * Dùng Promise.all để insert song song.
   */
  async bulkAddToPantry(
    userId: number,
    items: CreatePantryFoodDto[],
  ): Promise<PantryFood[]> {
    const saved = await Promise.all(
      items.map((dto) => this.addToPantry(userId, dto)),
    );
    return saved;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // IMAGE ANALYSIS
  // ═══════════════════════════════════════════════════════════════════════════

  async saveAnalysisResult(data: {
    userId: number;
    imageUrl: string;
    detectedIngredients: any[];
    rawAiResponse: any;
    processingTimeMs: number;
  }): Promise<FoodImageAnalysis> {
    const analysis = this.analysisRepo.create({
      userId: data.userId,
      imageUrl: data.imageUrl,
      detectedIngredients: data.detectedIngredients,
      rawAiResponse: data.rawAiResponse,
      processingTimeMs: data.processingTimeMs,
      status: FoodImageAnalysisStatus.PENDING,
    });
    return this.analysisRepo.save(analysis);
  }

  async getAnalysisById(
    id: number,
    userId: number,
  ): Promise<FoodImageAnalysis> {
    const analysis = await this.analysisRepo.findOne({ where: { id } });

    if (!analysis) {
      throw new NotFoundException(`Không tìm thấy kết quả phân tích ID: ${id}`);
    }
    if (analysis.userId !== userId) {
      throw new ForbiddenException('Bạn không có quyền truy cập kết quả này');
    }
    return analysis;
  }

  async confirmAnalysis(
    id: number,
    userId: number,
    confirmedIngredients: Array<{
      foodId?: number;
      name: string;
      quantity: number;
      unit: string;
    }>,
  ): Promise<{ analysis: FoodImageAnalysis; addedToPantry: PantryFood[] }> {
    // 1. Validate ownership
    const analysis = await this.getAnalysisById(id, userId);

    // 2. Map confirmedIngredients → CreatePantryFoodDto[]
    //    Chỉ thêm những nguyên liệu đã match được foodId
    const pantryDtos: CreatePantryFoodDto[] = confirmedIngredients
      .filter((ing) => ing.foodId !== undefined && ing.foodId !== null)
      .map((ing) => ({
        foodId: ing.foodId as number,
        quantity: ing.quantity,
        unit: ing.unit,
        notes: ing.name,
      }));

    // 3. Bulk add to pantry
    const addedToPantry = await this.bulkAddToPantry(userId, pantryDtos);

    // 4. Update analysis record
    analysis.status = FoodImageAnalysisStatus.CONFIRMED;
    analysis.confirmedIngredients = confirmedIngredients;
    const savedAnalysis = await this.analysisRepo.save(analysis);

    this.logger.log(
      `Analysis #${id} confirmed — added ${addedToPantry.length} items to pantry for user ${userId}`,
    );

    // 5. Return both
    return { analysis: savedAnalysis, addedToPantry };
  }

  async getAnalysisHistory(
    userId: number,
    page: number,
    limit: number,
  ): Promise<{ data: FoodImageAnalysis[]; total: number }> {
    const [data, total] = await this.analysisRepo.findAndCount({
      where: { userId },
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return { data, total };
  }

  async deleteAnalysis(id: number, userId: number): Promise<void> {
    const analysis = await this.getAnalysisById(id, userId);
    await this.analysisRepo.remove(analysis);
  }
}
