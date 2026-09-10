import { MealService } from './meal.service';
import { Meal } from './entities/meal.entity';
import { MealFood } from './entities/meal-food.entity';
import { Food } from '../food/entities/food.entity';

describe('Meal portion persistence', () => {
  const fixture = { id: 42, name: 'Món kiểm thử', calories: 200, protein: 10, carbs: 20, fat: 5, servingSizes: [{ size: 100, unit: 'g' }] };
  function setup(food: any = fixture) {
    const existing: any = { id: 7, userId: 3, date: '2026-09-09', totalCalories: 999, mealFoods: [{ id: 9, foodId: 99 }] };
    const repo = {
      findOne: jest.fn().mockResolvedValue(existing),
      findOneOrFail: jest.fn().mockImplementation(async () => existing),
      save: jest.fn().mockImplementation(async meal => meal),
    };
    const children = { delete: jest.fn().mockResolvedValue({ affected: 1 }) };
    const foods = { findOneBy: jest.fn().mockResolvedValue(food) };
    const manager = {
      getRepository: jest.fn(entity => entity === Meal ? repo : entity === MealFood ? children : foods),
      create: jest.fn((_entity, row) => ({ ...row })),
      save: jest.fn(async (_entity, rows) => rows.map((row, i) => ({ ...row, id: 100 + i }))),
    };
    const service = new MealService({ manager: { transaction: fn => fn(manager) } } as any, {} as any, {} as any);
    return { service, repo, children, foods, existing };
  }
  it('replaces old cascade relations with saved rows and ignores ownership/total overrides', async () => {
    const { service, repo, existing } = setup();
    await service.update(7, 3, { userId: 88, totalCalories: 99999, mealFoods: [{ foodId: 42, quantity: 50, unit: 'g' }] });
    expect(repo.findOne).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 7, userId: 3, isDeleted: false } }));
    expect(existing.userId).toBe(3);
    expect(existing.totalCalories).toBe(100);
    expect(existing.mealFoods).toEqual([expect.objectContaining({ id: 100, mealId: 7, foodId: 42, quantity: 50, calories: 100 })]);
  });
  it.each([
    [fixture, 0.25, 'kg', 500],
    [{ ...fixture, servingSizes: [{ size: 250, unit: 'ml' }] }, 0.5, 'l', 400],
    [{ ...fixture, servingSizes: [], servingSize: 2, servingUnit: 'cái' }, 1, 'cái', 100],
  ])('calculates convertible and legacy portions consistently', async (food, quantity, unit, calories) => {
    const { service, existing } = setup(food);
    await service.update(7, 3, { mealFoods: [{ foodId: 42, quantity, unit }] });
    expect(existing.totalCalories).toBe(calories);
  });
  it.each([[0, 'g'], [0.001, 'g'], [1, 'bát'], [100, 'ml'], [10001, 'g']])('rejects invalid quantities/units before deleting the previous meal', async (quantity, unit) => {
    const { service, children } = setup();
    await expect(service.update(7, 3, { mealFoods: [{ foodId: 42, quantity, unit }] })).rejects.toThrow();
    expect(children.delete).not.toHaveBeenCalled();
  });
  it('rejects a missing or deleted food before changing the old meal', async () => {
    const { service, children, foods } = setup(null);
    await expect(service.update(7, 3, { mealFoods: [{ foodId: 42, quantity: 50, unit: 'g' }] })).rejects.toThrow();
    expect(foods.findOneBy).toHaveBeenCalledWith({ id: 42, isDeleted: false });
    expect(children.delete).not.toHaveBeenCalled();
  });
});
