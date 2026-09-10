import { DashboardService } from './dashboard.service';
import { mealDate, vietnamDate, weeklyPeriod } from './report-period';

describe('Weekly report', () => {
  afterEach(() => jest.useRealTimers());

  it('uses exactly seven Vietnamese calendar dates across year boundaries', () => {
    const period = weeklyPeriod(new Date('2025-12-31T17:00:00Z'));
    expect(period.startDate).toBe('2025-12-26');
    expect(period.endDate).toBe('2026-01-01');
    expect(period.start.toISOString()).toBe('2025-12-25T17:00:00.000Z');
    expect(period.endExclusive.toISOString()).toBe('2026-01-01T17:00:00.000Z');
    expect(period.endExclusive.getTime() - period.start.getTime()).toBe(7 * 86400000);
    expect(weeklyPeriod(new Date('2025-12-31T16:59:59.999Z')).endDate).toBe('2025-12-31');
  });

  it('handles leap days, SQL date strings and timestamp dates separately', () => {
    expect(weeklyPeriod(new Date('2024-03-01T00:00:00Z')).startDate).toBe('2024-02-24');
    expect(mealDate('2026-09-09')).toBe('2026-09-09');
    expect(mealDate(new Date('2026-09-09T00:00:00Z'))).toBe('2026-09-09');
    expect(vietnamDate('2026-09-08T17:01:00Z')).toBe('2026-09-09');
  });

  function setup(meals: any[] = [], water: any[] = []) {
    const mealRepo = { find: jest.fn().mockResolvedValue(meals) };
    const waterRepo = { find: jest.fn().mockResolvedValue(water) };
    const exerciseRepo = { find: jest.fn().mockResolvedValue([]) };
    const service = new DashboardService(mealRepo as any, waterRepo as any, exerciseRepo as any, {} as any);
    return { service, mealRepo, waterRepo, exerciseRepo };
  }

  it('does not turn missing logs into zero consumption; uses separate logged-day denominators', async () => {
    const { service } = setup([
      { date: '2026-09-08', totalCalories: '500' },
      { date: '2026-09-08', totalCalories: '700' },
      { date: '2026-09-09', totalCalories: '600' },
    ], [
      { datetime: '2026-09-08T17:05:00Z', amount: '250' },
      { datetime: '2026-09-09T06:00:00Z', amount: '500' },
    ]);
    const report = await service.getWeeklyReport(17);
    expect(report.totals.daysWithMeals).toBe(2);
    expect(report.totals.daysWithWater).toBe(1);
    expect(report.averages.caloriesPerLoggedDay).toBe(900);
    expect(report.averages.waterPerLoggedDay).toBe(750);
    const empty = await setup().service.getWeeklyReport(17);
    expect(empty.averages.caloriesPerLoggedDay).toBeNull();
    expect(empty.averages.waterPerLoggedDay).toBeNull();
    const zero = await setup([{ date: '2026-09-09', totalCalories: '0' }]).service.getWeeklyReport(17);
    expect(zero.averages.caloriesPerLoggedDay).toBe(0);
  });

  it('scopes all queries to the user and includes the first midnight but excludes the next midnight', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-09-09T08:00:00Z'));
    const { service, mealRepo, waterRepo, exerciseRepo } = setup();
    const report = await service.getWeeklyReport(17);
    expect(report.period).toMatchObject({ start: '2026-09-03', end: '2026-09-09', timeZone: 'Asia/Ho_Chi_Minh' });
    for (const repo of [mealRepo, waterRepo, exerciseRepo]) {
      expect(repo.find.mock.calls[0][0].where.userId).toBe(17);
    }
    const meals = mealRepo.find.mock.calls[0][0].where;
    expect(meals.isDeleted).toBe(false);
    expect(meals.date.objectLiteralParameters).toEqual({ startDate: '2026-09-03', nextDate: '2026-09-10' });
    const water = waterRepo.find.mock.calls[0][0].where;
    expect(water.isDeleted).toBe(false);
    expect(water.datetime.getSql('datetime')).toBe('datetime >= :reportStart AND datetime < :reportEnd');
    expect(water.datetime.objectLiteralParameters.reportStart.toISOString()).toBe('2026-09-02T17:00:00.000Z');
    expect(water.datetime.objectLiteralParameters.reportEnd.toISOString()).toBe('2026-09-09T17:00:00.000Z');
  });
});
