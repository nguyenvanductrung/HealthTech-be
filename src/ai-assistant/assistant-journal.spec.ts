import { dayJournal, mealJournal } from './assistant-journal';
import { CoreAssistantService } from './core-assistant.service';
import { Meal } from '../meal/entities/meal.entity';

describe('assistant journal context', () => {
  const breakfast: any = {
    id: 17, type: 'Breakfast', date: new Date('2026-09-10T00:00:00.000Z'), time: '08:15', notes: 'ít dầu',
    totalCalories: '420.5', totalProtein: '21.4', totalCarbs: '52', totalFat: '12',
    mealFoods: [
      { name: 'Phở bò', quantity: '1', unit: 'bát', isDeleted: false },
      { name: 'Món đã xóa', quantity: '99', unit: 'g', isDeleted: true },
    ],
  };

  it('keeps the saved meal items and labels nutrition as an estimate', () => {
    expect(mealJournal(breakfast)).toEqual(expect.objectContaining({
      source: 'meal', mealId: 17, date: '2026-09-10', foods: [{ name: 'Phở bò', quantity: 1, unit: 'bát' }],
      estimates: { calories: 420.5, proteinG: 21.4, carbsG: 52, fatG: 12 },
      coverage: expect.stringContaining('không đại diện cho cả ngày'),
    }));
  });

  it('does not turn missing diary entries into negative claims', () => {
    const journal = dayJournal('2026-09-10', [breakfast], 750, [{ durationMinutes: 30, caloriesBurned: 180 }]);
    expect(journal).toEqual(expect.objectContaining({ source: 'day', mealCount: 1, waterMl: 750 }));
    expect(journal.coverage).toContain('chưa đầy đủ');
    expect(journal.coverage).toContain('không ăn');
  });

  it('loads a referenced meal under the current user before giving it to AI', async () => {
    const manager = { findOne: jest.fn().mockResolvedValue(breakfast) };
    const service = new CoreAssistantService({} as any, {} as any, {} as any, {} as any, {} as any);
    const journal = await (service as any).journalContext(manager, 42, { scope: 'meal', mealId: 17 });
    expect(manager.findOne).toHaveBeenCalledWith(Meal, expect.objectContaining({
      where: { id: 17, userId: 42, isDeleted: false }, relations: ['mealFoods'],
    }));
    expect(journal.mealId).toBe(17);
  });
});
