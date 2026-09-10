import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between, Raw } from 'typeorm';
import { weeklyPeriod, mealDate, vietnamDate, REPORT_TIME_ZONE } from './report-period';
import { Meal } from '../meal/entities/meal.entity';
import { WaterIntake } from '../water/entities/water-intake.entity';
import { ExerciseSession } from '../exercise/entities/exercise-session.entity';
import { Goal, GoalStatus } from '../goals/entities/goal.entity';

@Injectable()
export class DashboardService {
  constructor(
    @InjectRepository(Meal)
    private mealRepository: Repository<Meal>,
    @InjectRepository(WaterIntake)
    private waterIntakeRepository: Repository<WaterIntake>,
    @InjectRepository(ExerciseSession)
    private exerciseSessionRepository: Repository<ExerciseSession>,
    @InjectRepository(Goal)
    private goalRepository: Repository<Goal>,
  ) {}

  async getDashboardData(userId: number): Promise<any> {
    const today = new Date();
    const startOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const endOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 23, 59, 59);

    // Get today's meal data
    const todayMeals = await this.mealRepository.find({
      where: {
        userId,
        date: Between(startOfDay, endOfDay),
        isDeleted: false,
      },
    });

    // Get today's water intake data
    const todayWaterIntake = await this.waterIntakeRepository.find({
      where: {
        userId,
        datetime: Between(startOfDay, endOfDay),
        isDeleted: false,
      },
    });

    // Get today's exercise data
    const todayExercises = await this.exerciseSessionRepository.find({
      where: {
        userId,
        startedAt: Between(startOfDay, endOfDay),
      },
    });

    // Get current goal
    const currentGoal = await this.goalRepository.findOne({
      where: {
        userId,
        status: GoalStatus.ACTIVE,
      },
      order: { createdAt: 'DESC' },
    });

    // Calculate total calories consumed today
    const totalCaloriesConsumed = todayMeals.reduce((sum, meal) => sum + Number(meal.totalCalories || 0), 0);
    const totalProteinConsumed = todayMeals.reduce((sum, meal) => sum + Number(meal.totalProtein || 0), 0);
    const totalCarbsConsumed = todayMeals.reduce((sum, meal) => sum + Number(meal.totalCarbs || 0), 0);
    const totalFatConsumed = todayMeals.reduce((sum, meal) => sum + Number(meal.totalFat || 0), 0);

    // Calculate total calories burned today
    const totalCaloriesBurned = todayExercises.reduce((sum, session) => sum + Number(session.caloriesBurned || 0), 0);

    // Calculate total water intake today
    const totalWaterIntake = todayWaterIntake.reduce((sum, water) => sum + Number(water.amount || 0), 0);

    // Calculate net calories
    const netCalories = totalCaloriesConsumed - totalCaloriesBurned;

    return {
      today: {
        date: today,
        meals: todayMeals,
        waterIntake: todayWaterIntake,
        exerciseSessions: todayExercises,
        nutrition: {
          caloriesConsumed: totalCaloriesConsumed,
          caloriesBurned: totalCaloriesBurned,
          netCalories,
          protein: totalProteinConsumed,
          carbs: totalCarbsConsumed,
          fat: totalFatConsumed,
          waterIntake: totalWaterIntake,
        },
      },
      currentGoal,
      progress: this.calculateProgress(totalCaloriesConsumed, totalWaterIntake, currentGoal),
    };
  }

  private calculateProgress(caloriesConsumed: number, waterIntake: number, goal: any): any {
    if (!goal) {
      return {
        caloriesProgress: 0,
        waterProgress: 0,
        hasActiveGoal: false,
      };
    }

    const calorieTarget = Number(goal.targetCalories || 0);
    const waterTarget = Number(goal.targetWater || 0);
    const caloriesProgress = calorieTarget > 0
      ? Math.min((caloriesConsumed / calorieTarget) * 100, 100)
      : 0;
    const waterProgress = waterTarget > 0
      ? Math.min((waterIntake / waterTarget) * 100, 100)
      : 0;

    return {
      hasActiveGoal: true,
      caloriesProgress,
      waterProgress,
      caloriesRemaining: Math.max(calorieTarget - caloriesConsumed, 0),
      waterRemaining: Math.max(waterTarget - waterIntake, 0),
    };
  }

  async getWeeklyReport(userId: number): Promise<any> {
    const period = weeklyPeriod();
    const timestampRange = () => Raw(
      alias => `${alias} >= :reportStart AND ${alias} < :reportEnd`,
      { reportStart: period.start, reportEnd: period.endExclusive },
    );
    const [weeklyMeals, weeklyExercises, weeklyWaterIntake] = await Promise.all([
      this.mealRepository.find({ where: {
        userId, isDeleted: false,
        date: Raw(alias => `${alias} >= :startDate AND ${alias} < :nextDate`,
          { startDate: period.startDate, nextDate: period.nextDate }),
      } }),
      this.exerciseSessionRepository.find({ where: { userId, startedAt: timestampRange() } }),
      this.waterIntakeRepository.find({ where: { userId, isDeleted: false, datetime: timestampRange() } }),
    ]);
    const daysWithMeals = new Set(weeklyMeals.map(meal => mealDate(meal.date))).size;
    const daysWithWater = new Set(weeklyWaterIntake.map(water => vietnamDate(water.datetime))).size;
    const totalCalories = weeklyMeals.reduce((sum, meal) => sum + Number(meal.totalCalories || 0), 0);
    const totalCaloriesBurned = weeklyExercises.reduce((sum, session) => sum + Number(session.caloriesBurned || 0), 0);
    const totalWaterIntake = weeklyWaterIntake.reduce((sum, water) => sum + Number(water.amount || 0), 0);

    return {
      period: { start: period.startDate, end: period.endDate, timeZone: REPORT_TIME_ZONE, includesToday: true },
      averages: {
        // Preserve the legacy fields for existing API consumers.
        dailyCalories: totalCalories / 7,
        dailyCaloriesBurned: totalCaloriesBurned / 7,
        dailyWaterIntake: totalWaterIntake / 7,
        netCalories: (totalCalories - totalCaloriesBurned) / 7,
        caloriesPerLoggedDay: daysWithMeals ? totalCalories / daysWithMeals : null,
        waterPerLoggedDay: daysWithWater ? totalWaterIntake / daysWithWater : null,
      },
      totals: { totalMeals: weeklyMeals.length, totalExerciseSessions: weeklyExercises.length,
        totalCalories, totalWaterIntake, daysWithMeals, daysWithWater },
    };
  }
}
