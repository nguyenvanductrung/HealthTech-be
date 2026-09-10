import { Meal } from '../meal/entities/meal.entity';

type MealFoodSnapshot = { name: string; quantity: number; unit: string };

function number(value: unknown) {
  return Number.isFinite(Number(value)) ? Number(value) : 0;
}

export function mealJournal(meal: Pick<Meal, 'id' | 'type' | 'date' | 'time' | 'notes' | 'totalCalories' | 'totalProtein' | 'totalCarbs' | 'totalFat' | 'mealFoods'>) {
  const foods = (meal.mealFoods || []).filter((food: any) => !food.isDeleted).map((food: MealFoodSnapshot) => ({
    name: food.name,
    quantity: number(food.quantity),
    unit: food.unit,
  }));
  return {
    source: 'meal' as const,
    mealId: meal.id,
    date: new Date(meal.date).toISOString().slice(0, 10),
    mealType: meal.type,
    time: meal.time,
    foods,
    estimates: {
      calories: number(meal.totalCalories), proteinG: number(meal.totalProtein),
      carbsG: number(meal.totalCarbs), fatG: number(meal.totalFat),
    },
    notes: meal.notes || undefined,
    coverage: 'Đây là một bữa đã ghi, không đại diện cho cả ngày.',
  };
}

export function dayJournal(date: string, meals: Meal[], waterMl: number, exercise: { durationMinutes?: number; caloriesBurned?: number }[]) {
  const mealSummaries = meals.map(mealJournal);
  return {
    source: 'day' as const,
    date,
    meals: mealSummaries,
    mealCount: mealSummaries.length,
    waterMl: number(waterMl),
    exercise: exercise.map(session => ({ durationMinutes: number(session.durationMinutes), caloriesBurned: number(session.caloriesBurned) })),
    coverage: 'Nhật ký có thể chưa đầy đủ. Không coi thời điểm chưa ghi là đã không ăn, không uống hoặc không tập.',
  };
}
