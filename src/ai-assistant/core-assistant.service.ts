import { BadRequestException, ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { DataSource, EntityManager, ILike, Raw } from 'typeorm';
import { createHash, randomUUID } from 'crypto';
import { AssistantChatDto } from './dto/assistant-chat.dto';
import { ChatMessage, MessageType } from './entities/chat-message.entity';
import { AssistantRequest } from './entities/assistant-request.entity';
import { AssistantModelService, AssistantPlan } from './services/assistant-model.service';
import { MealService } from '../meal/meal.service';
import { WaterService } from '../water/water.service';
import { Food } from '../food/entities/food.entity';
import { User } from '../user/entities/user.entity';
import { ProfileService } from '../profile/profile.service';
import { Meal } from '../meal/entities/meal.entity';
import { WaterIntake } from '../water/entities/water-intake.entity';
import { ExerciseSession } from '../exercise/entities/exercise-session.entity';
import { AssistantJournalContextDto } from './dto/assistant-chat.dto';
import { dayJournal, mealJournal } from './assistant-journal';

const PROVIDER_UNAVAILABLE_REPLY = 'Trợ lý AI đang tạm không kết nối được. Bạn có thể thử lại sau; hiện mình vẫn hỗ trợ ghi nước hoặc xem thống kê hôm nay.';

@Injectable()
export class CoreAssistantService {
  constructor(private readonly db: DataSource, private readonly model: AssistantModelService,
    private readonly meals: MealService, private readonly water: WaterService,
    private readonly profiles: ProfileService) {}

  async chat(userId: number, dto: AssistantChatDto): Promise<any> {
    if (!Number.isInteger(userId) || userId < 1) throw new BadRequestException('Tài khoản không hợp lệ');
    if (!!dto.confirmationId !== !!dto.decision) throw new BadRequestException('Cần mã xác nhận và lựa chọn xác nhận/hủy');
    const payloadHash = createHash('sha256').update(JSON.stringify([dto.message, dto.context, dto.journal, dto.confirmationId, dto.decision])).digest('hex');
    // Serialize user commands across server processes. Action, history and receipt commit together.
    return this.db.transaction(async manager => {
      await manager.query('SELECT pg_advisory_xact_lock($1, $2)', [72431, userId]);
      if (!await manager.findOneBy(User, { id: userId })) throw new NotFoundException('Không tìm thấy tài khoản');
      const receipt = await manager.findOneBy(AssistantRequest, { userId, requestId: dto.requestId });
      if (receipt) {
        if (receipt.payloadHash !== payloadHash) throw new ConflictException('Mã gửi đã được dùng cho nội dung khác');
        return receipt.result;
      }
      const latest = await manager.findOne(ChatMessage, { where: { userId }, order: { createdAt: 'DESC', id: 'DESC' } });
      const pending = latest?.context?.pending;
      let response: string;
      let status = 'completed';
      let action = 'CHAT';
      const context: Record<string, any> = {};
      if (dto.confirmationId) {
        if (!pending || pending.id !== dto.confirmationId || Date.now() > pending.expiresAt) throw new ConflictException('Yêu cầu đã hết hạn hoặc đã xử lý. Hãy gửi lại nội dung mới.');
        action = pending.action;
        if (dto.decision === 'cancel') { response = 'Đã hủy. Không có dữ liệu nào được lưu.'; status = 'cancelled'; }
        else if (action === 'ADD_WATER') {
          const record = await this.water.create(pending.data, userId, manager);
          response = `Đã lưu ${record.amount} ml nước. Mã bản ghi: ${record.id}.`;
          context.result = { recordId: record.id, amount: Number(record.amount) };
        } else if (action === 'ADD_MEAL') {
          const meal = await this.meals.create(userId, pending.data, manager);
          response = `Đã lưu bữa ăn #${meal.id}: ${Number(meal.totalCalories)} kcal.`;
          context.result = { recordId: meal.id, calories: Number(meal.totalCalories) };
        } else throw new BadRequestException('Hành động không được hỗ trợ');
      } else {
        const history = await manager.find(ChatMessage, { where: { userId }, order: { createdAt: 'DESC', id: 'DESC' }, take: 12 });
        // Do not feed an outage message back to the model. Otherwise a local model
        // can imitate the latest fallback answer and repeat it indefinitely.
        const modelHistory = history
          .filter(entry => entry.context?.providerUnavailable !== true && entry.response !== PROVIDER_UNAVAILABLE_REPLY)
          .slice(0, 4)
          .reverse();
        const journal = await this.journalContext(manager, userId, dto.journal);
        const profile = await this.profileContext(userId);
        const { plan, providerUnavailable } = await this.planWithFallback(dto.message, modelHistory, journal ? { ...profile, journal } : profile);
        if (journal) context.journal = journal.source === 'meal'
          ? { source: journal.source, mealId: journal.mealId, date: journal.date, coverage: journal.coverage }
          : { source: journal.source, date: journal.date, coverage: journal.coverage, mealCount: journal.mealCount };
        action = plan.action;
        if (action === 'ADD_WATER' || action === 'ADD_MEAL') {
          const proposed = await this.prepareAction(manager, plan);
          if ('question' in proposed) { response = proposed.question; status = 'needs_info'; }
          else {
            context.pending = { id: randomUUID(), action, data: proposed.data, expiresAt: Date.now() + 10 * 60 * 1000 };
            response = proposed.summary + ' Bạn xác nhận lưu không?';
            status = 'needs_confirmation';
          }
        } else if (action === 'READ_STATS') {
          const date = this.date(plan.date);
          const [meals, water] = await Promise.all([this.meals.getDailyStats(userId, date), this.water.getStatsByDate(userId, date)]);
          response = `Ngày ${date}: ${meals.totalMeals} bữa, ${meals.totalCalories} kcal; đã uống ${water.totalDrank} ml nước.`;
          context.result = { date, calories: meals.totalCalories, waterMl: water.totalDrank, meals: meals.totalMeals };
        } else {
          response = plan.reply.trim() || 'Bạn muốn ghi nước, ghi bữa ăn hay xem thống kê?';
          if (/(đã|vừa)\s+(lưu|ghi|thêm|xóa|cập nhật|thực hiện)/i.test(response)) response = 'Chưa có thao tác ghi dữ liệu nào được thực hiện. Hãy nêu lượng nước hoặc bữa ăn cần ghi để mình chuẩn bị xác nhận.';
          if (providerUnavailable) status = 'ai_unavailable';
        }
        if (providerUnavailable) context.providerUnavailable = true;
      }
      context.action = action;
      context.status = status;
      const saved = await manager.save(ChatMessage, manager.create(ChatMessage, { userId, platform: 'WEB', platformUserId: `user_${userId}`,
        messageType: MessageType.TEXT, message: dto.message, response, intent: action, confidence: 0, context }));
      const result = { response, messageId: String(saved.id), timestamp: saved.createdAt.toISOString(), status,
        action, confirmationId: context.pending?.id, result: context.result, suggestions: (await this.getSuggestions()).suggestions };
      await manager.save(AssistantRequest, { userId, requestId: dto.requestId, payloadHash, result });
      return result;
    });
  }

  /**
   * Keep safe, deterministic commands available when the configured AI provider
   * is temporarily unavailable. The fallback never invents a meal or gives a
   * health answer, and mutations still go through the existing confirmation flow.
   */
  private async planWithFallback(message: string, history: { message: string; response: string }[], userContext?: Record<string, unknown>) {
    try {
      return { plan: await this.model.plan(message, history, false, userContext), providerUnavailable: false };
    } catch (error) {
      if (!(error instanceof ServiceUnavailableException)) throw error;
      return { plan: this.fallbackPlan(message), providerUnavailable: true };
    }
  }

  private async profileContext(userId: number): Promise<Record<string, unknown>> {
    const profile = await this.profiles.findByUserId(userId);
    if (!profile) return {};
    return Object.fromEntries(Object.entries({
      age: profile.age,
      gender: profile.gender,
      heightCm: Number(profile.height) || undefined,
      weightKg: Number(profile.weight) || undefined,
      activityLevel: profile.activityLevel,
      goalType: profile.goalType,
      personalGoals: profile.personalGoals,
      allergies: profile.allergies,
      medicalConditions: profile.medicalConditions,
      healthIssues: profile.healthIssues,
      bmrEstimate: Number(profile.bmr) || undefined,
      tdeeEstimate: Number(profile.tdee) || undefined,
      dailyCalorieGoal: Number(profile.dailyCalorieGoal) || undefined,
      dailyProteinGoal: Number(profile.dailyProteinGoal) || undefined,
      dailyCarbGoal: Number(profile.dailyCarbGoal) || undefined,
      dailyFatGoal: Number(profile.dailyFatGoal) || undefined,
      dailyWaterGoalMl: Number(profile.dailyWaterGoal) || undefined,
    }).filter(([, value]) => value !== undefined && value !== null));
  }

  /**
   * The browser may provide a reference only. Nutritional values and meal items
   * are fetched here with user ownership enforced before the model sees them.
   */
  private async journalContext(manager: EntityManager, userId: number, reference?: AssistantJournalContextDto) {
    if (!reference) return undefined;
    if (reference.scope === 'meal') {
      const meal = await manager.findOne(Meal, {
        where: { id: reference.mealId, userId, isDeleted: false },
        relations: ['mealFoods'],
      });
      if (!meal) throw new NotFoundException('Không tìm thấy bữa ăn trong nhật ký của bạn');
      return mealJournal(meal);
    }
    const date = this.date(reference.date);
    const start = new Date(`${date}T00:00:00+07:00`);
    const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
    const dayRange = () => Raw(alias => `${alias} >= :journalStart AND ${alias} < :journalEnd`, {
      journalStart: start,
      journalEnd: end,
    });
    const [meals, water, exercise] = await Promise.all([
      manager.getRepository(Meal).find({
        where: { userId, isDeleted: false, date: Raw(alias => `${alias} = :journalDate`, { journalDate: date }) },
        relations: ['mealFoods'], order: { time: 'ASC' },
      }),
      manager.getRepository(WaterIntake).find({ where: { userId, isDeleted: false, datetime: dayRange() } }),
      manager.getRepository(ExerciseSession).find({ where: { userId, startedAt: dayRange() } }),
    ]);
    return dayJournal(date, meals, water.reduce((sum, item) => sum + Number(item.amount || 0), 0), exercise);
  }

  private fallbackPlan(message: string): AssistantPlan {
    const normalized = message.toLocaleLowerCase('vi-VN');
    const isWaterCommand = /\b(ghi|them|thêm|uống|log)\b/.test(normalized) && /\b(nước|nuoc|water)\b/.test(normalized);
    if (isWaterCommand) {
      const amount = normalized.match(/(\d+(?:[.,]\d+)?)\s*(ml|lít|lit|l)\b/);
      if (amount) {
        const value = Number(amount[1].replace(',', '.'));
        const multiplier = amount[2] === 'ml' ? 1 : 1000;
        const millilitres = value * multiplier;
        if (Number.isFinite(millilitres) && millilitres > 0 && millilitres <= 5000) {
          return { action: 'ADD_WATER', reply: '', amount: millilitres };
        }
      }
      return { action: 'ADD_WATER', reply: '' };
    }

    if (/\b(thống kê|thong ke|tổng quan|tong quan)\b/.test(normalized)) {
      return { action: 'READ_STATS', reply: '' };
    }

    return {
      action: 'CHAT',
      reply: PROVIDER_UNAVAILABLE_REPLY,
    };
  }

  private date(value?: string) {
    const date = value || new Date().toLocaleDateString('sv-SE');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) throw new BadRequestException('Ngày không hợp lệ, cần YYYY-MM-DD');
    return date;
  }

  private async prepareAction(manager: EntityManager, plan: AssistantPlan): Promise<{ question: string } | { data: any; summary: string }> {
    const date = this.date(plan.date);
    if (plan.action === 'ADD_WATER') {
      if (plan.amount === undefined) return { question: 'Bạn muốn ghi bao nhiêu ml nước?' };
      if (!Number.isFinite(plan.amount) || plan.amount <= 0 || plan.amount > 5000) throw new BadRequestException('Lượng nước mỗi lần phải lớn hơn 0 và không quá 5000 ml');
      const datetime = plan.date ? new Date(`${date}T12:00:00`).toISOString() : new Date().toISOString();
      return { data: { amount: plan.amount, datetime }, summary: `Ghi ${plan.amount} ml nước ngày ${date}.` };
    }
    if (!['Breakfast', 'Lunch', 'Dinner', 'Snack'].includes(plan.mealType || '') || !Array.isArray(plan.foods) || !plan.foods.length) return { question: 'Bạn ăn bữa sáng, trưa, tối hay phụ? Hãy cho biết từng món, số lượng và đơn vị (ví dụ 200 g).' };
    if (plan.foods.length > 20) throw new BadRequestException('Mỗi bữa tối đa 20 món');
    const items: { foodId: number; quantity: number; unit: string }[] = [];
    const labels: string[] = [];
    for (const item of plan.foods) {
      if (!item || typeof item.name !== 'string' || item.name.length > 100 || !item.name.trim() || !Number.isFinite(item.quantity) || item.quantity <= 0 || item.quantity > 10000 || typeof item.unit !== 'string') throw new BadRequestException('Món ăn cần tên, lượng dương và đơn vị hợp lệ');
      // Exact match only: no fuzzy guesses or model-invented IDs.
      const name = item.name.trim().replace(/[\\%_]/g, '\\$&');
      const matches = await manager.find(Food, { where: [{ name: ILike(name), isDeleted: false }, { nameEn: ILike(name), isDeleted: false }], take: 2 });
      if (matches.length !== 1) return { question: `Chưa xác định được duy nhất thực phẩm “${item.name}”. Hãy dùng tên chính xác trong mục Thực phẩm hoặc thêm món vào danh mục trước.` };
      const food = matches[0];
      const unit = item.unit.toLowerCase().trim();
      const supported = (food.servingSizes || []).some(s => s.unit.toLowerCase() === unit) || ['g','kg','mg'].includes(unit) && ['g','kg','mg'].includes(food.servingSizes?.[0]?.unit || 'g') || ['ml','l'].includes(unit) && ['ml','l'].includes(food.servingSizes?.[0]?.unit || 'g');
      if (!supported) return { question: `Đơn vị “${unit}” chưa có khẩu phần đáng tin cậy cho ${food.name}. Hãy dùng đơn vị ${food.servingSizes?.[0]?.unit || 'g'}.` };
      items.push({ foodId: food.id, quantity: item.quantity, unit });
      labels.push(`${item.quantity} ${unit} ${food.name}`);
    }
    const typeNames = { Breakfast: 'sáng', Lunch: 'trưa', Dinner: 'tối', Snack: 'phụ' };
    const times = { Breakfast: '08:00', Lunch: '12:00', Dinner: '19:00', Snack: '15:00' };
    return { data: { type: plan.mealType, date, time: times[plan.mealType!], notes: 'Ghi qua trợ lý AI', mealFoods: items }, summary: `Ghi bữa ${typeNames[plan.mealType!]} ngày ${date}: ${labels.join(', ')}.` };
  }

  async getChatHistory(userId: number, limit = 50, offset = 0) {
    const [messages, total] = await this.db.getRepository(ChatMessage).findAndCount({ where: { userId }, order: { createdAt: 'DESC', id: 'DESC' }, take: limit, skip: offset });
    return { userId, messages: messages.map(m => ({ id: String(m.id), message: m.message, response: m.response, timestamp: m.createdAt.toISOString(), context: m.context,
      status: m.context?.status, confirmationId: m.context?.pending?.expiresAt > Date.now() ? m.context.pending.id : undefined })), total, hasMore: offset + messages.length < total };
  }

  async clearChatHistory(userId: number) {
    return this.db.transaction(async manager => {
      await manager.query('SELECT pg_advisory_xact_lock($1, $2)', [72431, userId]);
      const result = await manager.delete(ChatMessage, { userId });
      return { message: 'Đã xóa lịch sử chat', deletedCount: result.affected || 0 };
    });
  }
  async askQuestion(userId: number, question: string, context?: string) {
    const plan = await this.model.plan(question, [], true, await this.profileContext(userId));
    return { answer: plan.reply, confidence: null, sources: [], relatedQuestions: [] };
  }
  async getSuggestions(context?: string) {
    return { suggestions: ['Ghi 250 ml nước', 'Xem thống kê hôm nay', 'Ghi bữa trưa'].map(question => ({ question, category: 'general', description: question })) };
  }
  getAssistantStatus() { return this.model.status(); }
}
