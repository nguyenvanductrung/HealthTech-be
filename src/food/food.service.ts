import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { foldedSql, searchTerms } from './vietnamese-search';

// ─── Entities (Imported with requested names/aliases) ─────────────────────────
import { Food as FoodEntity } from './entities/food.entity';
import { UserFoodPreference as UserFoodPreferenceEntity } from './entities/user-food-preference.entity';
import { PantryFood as PantryFoodEntity } from './entities/pantry-food.entity';
import {
  FoodImageAnalysisEntity,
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

@Injectable()
export class FoodService {
  private readonly logger = new Logger(FoodService.name);

  constructor(
    @InjectRepository(FoodEntity)
    private readonly foodRepo: Repository<FoodEntity>,

    @InjectRepository(UserFoodPreferenceEntity)
    private readonly preferenceRepo: Repository<UserFoodPreferenceEntity>,

    @InjectRepository(PantryFoodEntity)
    private readonly pantryRepo: Repository<PantryFoodEntity>,

    @InjectRepository(FoodImageAnalysisEntity)
    private readonly analysisRepo: Repository<FoodImageAnalysisEntity>,
  ) {}

  // ═══════════════════════════════════════════════════════════════════════════
  // FOOD CRUD
  // ═══════════════════════════════════════════════════════════════════════════

  async createFood(dto: CreateFoodDto): Promise<FoodEntity> {
    const food = this.foodRepo.create(dto as Partial<FoodEntity>);
    return this.foodRepo.save(food);
  }

  async findAllFoods(dto: FoodSearchDto): Promise<{
    data: FoodEntity[];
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

  async findFoodById(id: number): Promise<FoodEntity> {
    const food = await this.foodRepo.findOne({
      where: { id, isDeleted: false },
    });
    if (!food) {
      throw new NotFoundException(`Không tìm thấy thực phẩm với ID: ${id}`);
    }
    return food;
  }

  async findFoodByName(name: string): Promise<FoodEntity | null> {
    return this.foodRepo.findOne({
      where: { name, isDeleted: false },
    });
  }

  async updateFood(id: number, dto: UpdateFoodDto): Promise<FoodEntity> {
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
  ): Promise<{ data: FoodEntity[]; total: number }> {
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

    if (query) {
      const text = foldedSql("concat_ws(' ', food.name, food.nameEn, array_to_string(food.keywords, ' '))");
      searchTerms(query).forEach((term, index) => {
        qb.andWhere(`${text} LIKE :foodTerm${index}`, { [`foodTerm${index}`]: term });
      });
    }

    if (category) {
      qb.andWhere(':category = ANY(food.categories)', { category });
    }

    qb.orderBy(`food.${sortBy}`, sortOrder)
      .skip((page - 1) * limit)
      .take(limit);

    const [data, total] = await qb.getManyAndCount();
    return { data, total };
  }

  async getFoodsByCategory(category: string): Promise<FoodEntity[]> {
    return this.foodRepo
      .createQueryBuilder('food')
      .where('food.isDeleted = :isDeleted', { isDeleted: false })
      .andWhere(':category = ANY(food.categories)', { category })
      .orderBy('food.name', 'ASC')
      .getMany();
  }

  async fuzzyMatchFoods(
    names: string[],
  ): Promise<Map<string, FoodEntity | null>> {
    const result = new Map<string, FoodEntity | null>();

    await Promise.all(
      names.map(async (name) => {
        const food = await this.foodRepo
          .createQueryBuilder('food')
          .where('food.isDeleted = :isDeleted', { isDeleted: false })
          .andWhere('(food.name ILIKE :q OR food.nameEn ILIKE :q)', {
            q: `%${name}%`,
          })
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
  ): Promise<UserFoodPreferenceEntity> {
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

  async getPreferences(userId: number): Promise<UserFoodPreferenceEntity[]> {
    return this.preferenceRepo.find({
      where: { userId, isActive: true },
      relations: ['food'],
      order: { updatedAt: 'DESC' },
    });
  }

  async getPreferenceByFoodId(
    userId: number,
    foodId: number,
  ): Promise<UserFoodPreferenceEntity | null> {
    return this.preferenceRepo.findOne({
      where: { userId, foodId },
      relations: ['food'],
    });
  }

  async updatePreference(
    userId: number,
    foodId: number,
    dto: UpdateFoodPreferenceDto,
  ): Promise<UserFoodPreferenceEntity> {
    const pref = await this.preferenceRepo.findOne({
      where: { userId, foodId },
    });
    if (!pref) {
      throw new NotFoundException(
        `Không tìm thấy sở thích cho foodId: ${foodId}`,
      );
    }
    Object.assign(pref, dto);
    return this.preferenceRepo.save(pref);
  }

  async deletePreference(userId: number, foodId: number): Promise<void> {
    const pref = await this.preferenceRepo.findOne({
      where: { userId, foodId },
    });
    if (!pref) {
      throw new NotFoundException(
        `Không tìm thấy sở thích cho foodId: ${foodId}`,
      );
    }
    await this.preferenceRepo.remove(pref);
  }

  async getFoodsByPreferenceType(
    userId: number,
    type: string,
  ): Promise<FoodEntity[]> {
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
  ): Promise<PantryFoodEntity> {
    await this.findFoodById(dto.foodId);

    const item = this.pantryRepo.create({ userId, ...dto });
    return this.pantryRepo.save(item);
  }

  async getPantry(
    userId: number,
  ): Promise<(PantryFoodEntity & { food: FoodEntity })[]> {
    const items = await this.pantryRepo
      .createQueryBuilder('pantry')
      .leftJoinAndSelect('pantry.food', 'food')
      .where('pantry.userId = :userId', { userId })
      .andWhere('food.isDeleted = :isDeleted', { isDeleted: false })
      .orderBy('pantry.createdAt', 'DESC')
      .getMany();

    return items as (PantryFoodEntity & { food: FoodEntity })[];
  }

  async getPantryItemById(
    userId: number,
    id: number,
  ): Promise<PantryFoodEntity> {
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
  ): Promise<PantryFoodEntity> {
    const item = await this.getPantryItemById(userId, id);
    Object.assign(item, dto);
    return this.pantryRepo.save(item);
  }

  async removeFromPantry(userId: number, id: number): Promise<void> {
    const item = await this.getPantryItemById(userId, id);
    await this.pantryRepo.remove(item);
  }

  async bulkAddToPantry(
    userId: number,
    items: CreatePantryFoodDto[],
  ): Promise<PantryFoodEntity[]> {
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
  }): Promise<FoodImageAnalysisEntity> {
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
  ): Promise<FoodImageAnalysisEntity> {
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
    confirmedIngredients: any[],
  ): Promise<{
    analysis: FoodImageAnalysisEntity;
    addedToPantry: PantryFoodEntity[];
  }> {
    // 1. getAnalysisById để validate
    const analysis = await this.getAnalysisById(id, userId);

    // 2. Map confirmedIngredients → CreatePantryFoodDto[]
    const pantryDtos: CreatePantryFoodDto[] = confirmedIngredients
      .filter((ing) => ing.foodId !== undefined && ing.foodId !== null)
      .map((ing) => ({
        foodId: ing.foodId as number,
        quantity: ing.quantity,
        unit: ing.unit,
        notes: ing.name,
      }));

    // 3. bulkAddToPantry
    const addedToPantry = await this.bulkAddToPantry(userId, pantryDtos);

    // 4. Update analysis status='confirmed', confirmedIngredients
    analysis.status = FoodImageAnalysisStatus.CONFIRMED;
    analysis.confirmedIngredients = confirmedIngredients;
    const savedAnalysis = await this.analysisRepo.save(analysis);

    this.logger.log(
      `Analysis #${id} confirmed — added ${addedToPantry.length} items to pantry for user ${userId}`,
    );

    // 5. Return cả hai
    return { analysis: savedAnalysis, addedToPantry };
  }

  async getAnalysisHistory(
    userId: number,
    page: number,
    limit: number,
  ): Promise<{ data: FoodImageAnalysisEntity[]; total: number }> {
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
