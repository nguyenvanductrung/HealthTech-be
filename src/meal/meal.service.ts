import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between, EntityManager } from 'typeorm';
import { Meal } from './entities/meal.entity';
import { MealFood } from './entities/meal-food.entity';
import { Food } from '../food/entities/food.entity';

@Injectable()
export class MealService {
  constructor(
    @InjectRepository(Meal)
    private mealRepository: Repository<Meal>,
    @InjectRepository(MealFood)
    private mealFoodRepository: Repository<MealFood>,
    @InjectRepository(Food)
    private foodRepository: Repository<Food>,
  ) {}

  async create(userId: number, dto: any, manager?: EntityManager): Promise<Meal> {
    if (!manager) return this.mealRepository.manager.transaction(tx => this.create(userId, dto, tx));
    const mealRepo = manager.getRepository(Meal);
    const { rows, totals } = await this.prepareMealFoods(dto.mealFoods, manager);
    const meal = await mealRepo.save(mealRepo.create({ userId, type: dto.type, date: dto.date, time: dto.time, notes: dto.notes, ...totals }));
    for (const row of rows) row.mealId = meal.id;
    await manager.save(MealFood, rows);
    return mealRepo.findOneOrFail({ where: { id: meal.id, userId }, relations: ['mealFoods'] });
  }

  async findAll(userId: number): Promise<Meal[]> {
    return await this.mealRepository.find({
      where: { userId, isDeleted: false },
      order: { createdAt: 'DESC' },
      relations: ['mealFoods'],
    });
  }

  async findOne(id: number, userId: number): Promise<Meal> {
    const meal = await this.mealRepository.findOne({
      where: { id, userId, isDeleted: false },
      relations: ['mealFoods'],
    });
    if (!meal) {
      throw new NotFoundException(`Meal with ID ${id} not found`);
    }
    return meal;
  }

  async update(id: number, userId: number, updateMealDto: any): Promise<Meal> {
    return this.mealRepository.manager.transaction(async (manager) => {
      const mealRepo = manager.getRepository(Meal);
      const mealFoodRepo = manager.getRepository(MealFood);
      const meal = await mealRepo.findOne({
        where: { id, userId, isDeleted: false },
        relations: ['mealFoods'],
      });
      if (!meal) throw new NotFoundException(`Meal with ID ${id} not found`);

      const { mealFoods, ...changes } = updateMealDto;
      const editable = Object.fromEntries(['type', 'date', 'time', 'notes']
        .filter(key => changes[key] !== undefined).map(key => [key, changes[key]]));
      let totals = {};

      if (mealFoods !== undefined) {
        const prepared = await this.prepareMealFoods(mealFoods, manager);
        totals = prepared.totals;
        await mealFoodRepo.delete({ mealId: meal.id });
        for (const row of prepared.rows) row.mealId = meal.id;
        meal.mealFoods = await manager.save(MealFood, prepared.rows);
      }

      Object.assign(meal, {
        ...editable,
        date: changes.date ? new Date(changes.date) : meal.date,
        ...totals,
      });
      await mealRepo.save(meal);

      return mealRepo.findOneOrFail({
        where: { id: meal.id, userId },
        relations: ['mealFoods'],
      });
    });
  }

  async remove(id: number, userId: number): Promise<void> {
    const meal = await this.findOne(id, userId);
    meal.isDeleted = true;
    await this.mealRepository.save(meal);
  }



  /**
   * Lấy bữa ăn theo ngày
   */
  async findByDate(userId: number, date: string): Promise<Meal[]> {
    const startDate = new Date(date);
    startDate.setHours(0, 0, 0, 0);
    
    const endDate = new Date(date);
    endDate.setHours(23, 59, 59, 999);

    return await this.mealRepository.find({
      where: {
        userId,
        date: Between(startDate, endDate),
        isDeleted: false,
      },
      order: { date: 'ASC' },
      relations: ['mealFoods'],
    });
  }

  /**
   * Lấy bữa ăn theo khoảng thời gian
   */
  async findByDateRange(userId: number, startDate: string, endDate: string): Promise<Meal[]> {
    const start = new Date(startDate);
    start.setHours(0, 0, 0, 0);
    
    const end = new Date(endDate);
    end.setHours(23, 59, 59, 999);

    return await this.mealRepository.find({
      where: {
        userId,
        date: Between(start, end),
        isDeleted: false,
      },
      order: { date: 'ASC' },
      relations: ['mealFoods'],
    });
  }

  /**
   * Thống kê dinh dưỡng theo ngày
   */
  async getDailyStats(userId: number, date: string) {
    const meals = await this.findByDate(userId, date);
    
    const stats = {
      date,
      totalMeals: meals.length,
      totalCalories: 0,
      totalProtein: 0,
      totalCarbs: 0,
      totalFat: 0,
      totalFiber: 0,
      totalSugar: 0,
      totalSodium: 0,
      meals: meals.map(meal => ({
        id: meal.id,
        type: meal.type,
        time: meal.time,
        totalCalories: meal.totalCalories,
        totalProtein: meal.totalProtein,
        totalCarbs: meal.totalCarbs,
        totalFat: meal.totalFat,
      })),
    };

    meals.forEach(meal => {
      stats.totalCalories += Number(meal.totalCalories) || 0;
      stats.totalProtein += Number(meal.totalProtein) || 0;
      stats.totalCarbs += Number(meal.totalCarbs) || 0;
      stats.totalFat += Number(meal.totalFat) || 0;
      stats.totalFiber += Number(meal.totalFiber) || 0;
      stats.totalSugar += Number(meal.totalSugar) || 0;
      stats.totalSodium += Number(meal.totalSodium) || 0;
    });

    return stats;
  }

  /**
   * Thống kê dinh dưỡng theo tuần
   */
  async getWeeklyStats(userId: number, startDate: string) {
    const start = new Date(startDate);
    const end = new Date(start);
    end.setDate(end.getDate() + 6); // 7 ngày

    const meals = await this.findByDateRange(userId, startDate, end.toISOString().split('T')[0]);
    
    const stats = {
      startDate,
      endDate: end.toISOString().split('T')[0],
      totalMeals: meals.length,
      totalCalories: 0,
      totalProtein: 0,
      totalCarbs: 0,
      totalFat: 0,
      totalFiber: 0,
      totalSugar: 0,
      totalSodium: 0,
      averageCaloriesPerDay: 0,
      dailyStats: [] as Array<{date: string; meals: number; calories: number}>,
    };

    // Tính tổng dinh dưỡng
    meals.forEach(meal => {
      stats.totalCalories += Number(meal.totalCalories) || 0;
      stats.totalProtein += Number(meal.totalProtein) || 0;
      stats.totalCarbs += Number(meal.totalCarbs) || 0;
      stats.totalFat += Number(meal.totalFat) || 0;
      stats.totalFiber += Number(meal.totalFiber) || 0;
      stats.totalSugar += Number(meal.totalSugar) || 0;
      stats.totalSodium += Number(meal.totalSodium) || 0;
    });

    // Tính trung bình calo mỗi ngày
    stats.averageCaloriesPerDay = stats.totalCalories / 7;

    // Thống kê theo từng ngày
    for (let i = 0; i < 7; i++) {
      const currentDate = new Date(start);
      currentDate.setDate(currentDate.getDate() + i);
      const dateStr = currentDate.toISOString().split('T')[0];
      
      const dailyMeals = meals.filter(meal => 
        meal.date.toISOString().split('T')[0] === dateStr
      );
      
      const dailyCalories = dailyMeals.reduce((sum, meal) => 
        sum + (Number(meal.totalCalories) || 0), 0
      );

      stats.dailyStats.push({
        date: dateStr,
        meals: dailyMeals.length,
        calories: dailyCalories,
      });
    }

    return stats;
  }

  /**
   * Thống kê dinh dưỡng theo tháng
   */
  async getMonthlyStats(userId: number, year: number, month: number) {
    const startDate = new Date(year, month - 1, 1);
    const endDate = new Date(year, month, 0); // Ngày cuối cùng của tháng

    const meals = await this.findByDateRange(
      userId, 
      startDate.toISOString().split('T')[0], 
      endDate.toISOString().split('T')[0]
    );
    
    const stats = {
      year,
      month,
      totalMeals: meals.length,
      totalCalories: 0,
      totalProtein: 0,
      totalCarbs: 0,
      totalFat: 0,
      totalFiber: 0,
      totalSugar: 0,
      totalSodium: 0,
      averageCaloriesPerDay: 0,
      averageMealsPerDay: 0,
      daysWithMeals: 0,
    };

    // Tính tổng dinh dưỡng
    meals.forEach(meal => {
      stats.totalCalories += Number(meal.totalCalories) || 0;
      stats.totalProtein += Number(meal.totalProtein) || 0;
      stats.totalCarbs += Number(meal.totalCarbs) || 0;
      stats.totalFat += Number(meal.totalFat) || 0;
      stats.totalFiber += Number(meal.totalFiber) || 0;
      stats.totalSugar += Number(meal.totalSugar) || 0;
      stats.totalSodium += Number(meal.totalSodium) || 0;
    });

    // Tính các chỉ số trung bình
    const daysInMonth = endDate.getDate();
    stats.averageCaloriesPerDay = stats.totalCalories / daysInMonth;
    stats.averageMealsPerDay = stats.totalMeals / daysInMonth;

    // Đếm số ngày có bữa ăn
    const uniqueDays = new Set(
      meals.map(meal => meal.date.toISOString().split('T')[0])
    );
    stats.daysWithMeals = uniqueDays.size;

    return stats;
  }

  /**
   * Tính toán tỷ lệ dinh dưỡng dựa trên đơn vị đo
   */
  private calculateRatio(quantity: number, unit: string, servingSize: number, servingUnit: string): number {
    // Chuyển đổi về đơn vị chuẩn để tính ratio
    const quantityInStandardUnit = this.convertToStandardUnit(quantity, unit);
    const servingSizeInStandardUnit = this.convertToStandardUnit(servingSize, servingUnit);
    
    return quantityInStandardUnit / servingSizeInStandardUnit;
  }

  private async prepareMealFoods(items: any, manager: EntityManager) {
    if (!Array.isArray(items) || !items.length || items.length > 20) {
      throw new BadRequestException('Bữa ăn cần từ 1 đến 20 món');
    }

    const foodsRepo = manager.getRepository(Food);
    const rows: MealFood[] = [];
    const totals = { totalCalories: 0, totalProtein: 0, totalCarbs: 0, totalFat: 0, totalFiber: 0, totalSugar: 0, totalSodium: 0 };

    for (const item of items) {
      if (!Number.isInteger(item.foodId) || !Number.isFinite(item.quantity) || item.quantity <= 0 || item.quantity > 10000 || Math.abs(item.quantity * 100 - Math.round(item.quantity * 100)) > 0.000001 || typeof item.unit !== 'string') {
        throw new BadRequestException('Thực phẩm hoặc số lượng không hợp lệ');
      }

      const food = await foodsRepo.findOneBy({ id: item.foodId, isDeleted: false });
      if (!food) throw new NotFoundException('Không tìm thấy thực phẩm ' + item.foodId);

      const unit = item.unit.toLowerCase().trim();
      const servings = food.servingSizes?.length ? food.servingSizes : [{ size: food.servingSize ?? 100, unit: food.servingUnit || 'g' }];
      const matching = servings.find((serving) => serving.unit.trim().toLowerCase() === unit);
      const serving = matching || servings[0];
      const servingUnit = serving.unit.trim().toLowerCase();
      const sameDimension =
        (['g', 'kg', 'mg'].includes(unit) && ['g', 'kg', 'mg'].includes(servingUnit)) ||
        (['ml', 'l'].includes(unit) && ['ml', 'l'].includes(servingUnit));
      if (!matching && !sameDimension) throw new BadRequestException('Đơn vị chưa có khẩu phần xác định');

      const ratio = matching
        ? item.quantity / Number(serving.size)
        : this.calculateRatio(item.quantity, unit, Number(serving.size), servingUnit);
      if (!Number.isFinite(ratio) || ratio <= 0) throw new BadRequestException('Khẩu phần không hợp lệ');

      const row = manager.create(MealFood, { foodId: food.id, name: food.name, quantity: item.quantity, unit });
      for (const nutrient of ['calories', 'protein', 'carbs', 'fat', 'fiber', 'sugar', 'sodium']) {
        const value = Math.round(Number(food[nutrient] ?? 0) * ratio * 100) / 100;
        if (!Number.isFinite(value) || value < 0) throw new BadRequestException('Dữ liệu dinh dưỡng không hợp lệ');
        row[nutrient] = value;
        totals['total' + nutrient[0].toUpperCase() + nutrient.slice(1)] += value;
      }
      rows.push(row);
    }

    return { rows, totals };
  }

  /**
   * Chuyển đổi về đơn vị chuẩn (gram cho khối lượng, ml cho thể tích)
   */
  private convertToStandardUnit(quantity: number, unit: string): number {
    const unitLower = unit.toLowerCase();
    
    // Chuyển đổi khối lượng
    if (unitLower === 'kg') return quantity * 1000;
    if (unitLower === 'g' || unitLower === 'gram') return quantity;
    if (unitLower === 'mg') return quantity / 1000;
    
    // Chuyển đổi thể tích
    if (unitLower === 'l' || unitLower === 'liter') return quantity * 1000;
    if (unitLower === 'ml' || unitLower === 'milliliter') return quantity;
    
    // Đơn vị đếm (piece, slice, etc.) - giả sử 1 piece = 100g
    if (unitLower === 'piece' || unitLower === 'pieces' || 
        unitLower === 'slice' || unitLower === 'slices' ||
        unitLower === 'quả' || unitLower === 'cái' || unitLower === 'miếng') {
      return quantity * 100; // Giả định 1 piece = 100g
    }
    
    // Mặc định trả về quantity nếu không nhận diện được đơn vị
    return quantity;
  }

  /**
   * Cập nhật tổng dinh dưỡng của bữa ăn
   */
  private async updateMealNutrition(mealId: number): Promise<void> {
    const mealFoods = await this.mealFoodRepository.find({
      where: { mealId, isDeleted: false },
    });

    let totalCalories = 0;
    let totalProtein = 0;
    let totalCarbs = 0;
    let totalFat = 0;
    let totalFiber = 0;
    let totalSugar = 0;
    let totalSodium = 0;

    mealFoods.forEach(mealFood => {
      totalCalories += Number(mealFood.calories) || 0;
      totalProtein += Number(mealFood.protein) || 0;
      totalCarbs += Number(mealFood.carbs) || 0;
      totalFat += Number(mealFood.fat) || 0;
      totalFiber += Number(mealFood.fiber) || 0;
      totalSugar += Number(mealFood.sugar) || 0;
      totalSodium += Number(mealFood.sodium) || 0;
    });

    await this.mealRepository.update(mealId, {
      totalCalories,
      totalProtein,
      totalCarbs,
      totalFat,
      totalFiber,
      totalSugar,
      totalSodium,
    });
  }
}
