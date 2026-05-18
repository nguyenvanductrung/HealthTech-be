import {
  BadRequestException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as sharp from 'sharp';

import { DetectedIngredient } from '../entities/food-image-analysis.entity';
import { FoodService } from '../food.service';
import { Food } from '../entities/food.entity';

// ─── System Prompts ───────────────────────────────────────────────────────────

const IMAGE_ANALYSIS_PROMPT = `Bạn là chuyên gia ẩm thực Việt Nam. Nhìn vào ảnh và liệt kê TẤT CẢ
nguyên liệu/thực phẩm nhìn thấy. Trả về CHỈ JSON thuần, KHÔNG markdown:
{
  "ingredients": [{
    "name": "Tên tiếng Việt",
    "nameEn": "English name",
    "estimatedQuantity": 1,
    "unit": "piece|g|kg|ml|l",
    "confidence": 0.95,
    "category": "Vegetables|Fruits|Meat|Seafood|Dairy|Grains|Spices|Other"
  }],
  "mealSuggestions": ["Tên món có thể nấu từ các nguyên liệu này"]
}
Nếu không nhận ra thực phẩm, trả về ingredients: [].`;

const MEAL_ANALYSIS_PROMPT = `Bạn là chuyên gia ẩm thực Việt Nam. Cho tên món ăn, hãy liệt kê đầy đủ
nguyên liệu cần chuẩn bị. Trả về CHỈ JSON thuần, KHÔNG markdown:
{
  "mealName": "Tên món chuẩn",
  "servings": 2,
  "cookingTime": "30 phút",
  "difficulty": "Dễ|Trung bình|Khó",
  "ingredients": [{
    "name": "Tên tiếng Việt",
    "nameEn": "English name",
    "quantity": 200,
    "unit": "g|kg|ml|l|piece|tbsp|tsp",
    "isOptional": false,
    "category": "Vegetables|Fruits|Meat|Seafood|Dairy|Grains|Spices|Sauce|Other",
    "note": "ví dụ: thái mỏng"
  }]
}`;

// ─── Types ────────────────────────────────────────────────────────────────────

interface MealAnalysisResult {
  mealName: string;
  ingredients: Array<{
    name: string;
    nameEn: string;
    quantity: number;
    unit: string;
    isOptional: boolean;
    category: string;
    note?: string;
  }>;
  servings: number;
  cookingTime: string;
  difficulty: 'Dễ' | 'Trung bình' | 'Khó';
}

interface ImageAnalysisResult {
  ingredients: DetectedIngredient[];
  mealSuggestions: string[];
}

// ─────────────────────────────────────────────────────────────────────────────

@Injectable()
export class GeminiService {
  private readonly logger = new Logger(GeminiService.name);

  constructor(
    private readonly configService: ConfigService,
    private readonly foodService: FoodService,
  ) {}

  // ═══════════════════════════════════════════════════════════════════════════
  // TÍNH NĂNG 1: Upload ảnh → nhận diện nguyên liệu
  // ═══════════════════════════════════════════════════════════════════════════

  /** Resize ảnh về max 1024px, nén jpeg quality 80 */
  async resizeImage(buffer: Buffer): Promise<Buffer> {
    return sharp(buffer)
      .resize({ width: 1024, height: 1024, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 80 })
      .toBuffer();
  }

  /**
   * Chuyển buffer ảnh thành base64 data URL.
   * Lưu trực tiếp vào DB — không cần Cloudinary hay bất kỳ cloud storage nào (free).
   */
  bufferToDataUrl(buffer: Buffer): string {
    return `data:image/jpeg;base64,${buffer.toString('base64')}`;
  }

  /** Gửi ảnh (buffer) lên Gemini Vision → trích xuất danh sách nguyên liệu */
  async analyzeImageIngredients(imageBuffer: Buffer): Promise<ImageAnalysisResult> {
    const base64 = imageBuffer.toString('base64');
    const raw = await this.callGeminiVision(base64, IMAGE_ANALYSIS_PROMPT);
    const parsed = this.parseGeminiJSON(raw) as ImageAnalysisResult;

    return {
      ingredients: parsed.ingredients ?? [],
      mealSuggestions: parsed.mealSuggestions ?? [],
    };
  }

  /**
   * Full flow xử lý ảnh upload:
   * resize → analyze (Gemini) → upload (Cloudinary) → fuzzy match → save DB
   */
  async processImageUpload(
    file: Express.Multer.File,
    userId: number,
  ): Promise<{
    analysisId: number;
    imageUrl: string;
    detectedIngredients: DetectedIngredient[];
    mealSuggestions: string[];
    processingTimeMs: number;
  }> {
    const startTime = Date.now();

    // 1. Resize ảnh
    const resizedBuffer = await this.resizeImage(file.buffer);

    // 2. Analyze AI (Gemini Vision) — free tier
    const analysisResult = await this.analyzeImageIngredients(resizedBuffer);

    // 3. Convert ảnh → base64 data URL, lưu thẳng vào DB (không cần cloud storage)
    const imageUrl = this.bufferToDataUrl(resizedBuffer);

    const { ingredients, mealSuggestions } = analysisResult;

    // 4. Fuzzy match nguyên liệu → gán matchedFoodId
    const ingredientNames = ingredients.map((ing) => ing.name);
    const matchMap: Map<string, Food | null> =
      await this.foodService.fuzzyMatchFoods(ingredientNames);

    const enrichedIngredients: DetectedIngredient[] = ingredients.map((ing) => ({
      ...ing,
      matchedFoodId: matchMap.get(ing.name)?.id ?? undefined,
    }));

    const processingTimeMs = Date.now() - startTime;

    // 5. Lưu kết quả phân tích vào DB
    const analysis = await this.foodService.saveAnalysisResult({
      userId,
      imageUrl,
      detectedIngredients: enrichedIngredients,
      rawAiResponse: analysisResult,
      processingTimeMs,
    });

    this.logger.log(
      `Image processed for user ${userId} — ${enrichedIngredients.length} ingredients detected in ${processingTimeMs}ms`,
    );

    // 6. Return
    return {
      analysisId: analysis.id,
      imageUrl,
      detectedIngredients: enrichedIngredients,
      mealSuggestions,
      processingTimeMs,
    };
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // TÍNH NĂNG 2: Tên món ăn → liệt kê nguyên liệu
  // ═══════════════════════════════════════════════════════════════════════════

  async analyzeMealIngredients(
    mealName: string,
    notes?: string,
  ): Promise<MealAnalysisResult> {
    const notePart = notes ? `\nGhi chú thêm: ${notes}` : '';
    const prompt = `${MEAL_ANALYSIS_PROMPT}\n\nTên món: ${mealName}${notePart}`;

    const raw = await this.callGeminiText(prompt);
    const parsed = this.parseGeminiJSON(raw) as MealAnalysisResult;

    return {
      mealName: parsed.mealName ?? mealName,
      ingredients: parsed.ingredients ?? [],
      servings: parsed.servings ?? 2,
      cookingTime: parsed.cookingTime ?? 'Không xác định',
      difficulty: parsed.difficulty ?? 'Trung bình',
    };
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // PRIVATE HELPERS
  // ═══════════════════════════════════════════════════════════════════════════

  /** Gọi Gemini text-only, timeout 30s */
  private async callGeminiText(prompt: string): Promise<string> {
    const apiKey = this.configService.get<string>('GEMINI_API_KEY');
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key=${apiKey}`;

    const body = {
      contents: [
        {
          parts: [{ text: prompt }],
        },
      ],
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 8192,
      },
    };

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30_000);

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!res.ok) {
        const err = await res.text();
        this.logger.error('Gemini text API error', err);
        throw new BadRequestException(`Gemini API lỗi: ${res.status}`);
      }

      const data = await res.json() as any;
      return data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    } catch (err: any) {
      if (err.name === 'AbortError') {
        throw new BadRequestException('Gemini API timeout sau 30 giây');
      }
      throw err;
    } finally {
      clearTimeout(timeout);
    }
  }

  /** Gọi Gemini Vision với ảnh base64 + text prompt */
  private async callGeminiVision(
    base64: string,
    prompt: string,
  ): Promise<string> {
    const apiKey = this.configService.get<string>('GEMINI_API_KEY');
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key=${apiKey}`;

    const body = {
      contents: [
        {
          parts: [
            {
              inline_data: {
                mime_type: 'image/jpeg',
                data: base64,
              },
            },
            { text: prompt },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 8192,
      },
    };

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30_000);

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!res.ok) {
        const err = await res.text();
        this.logger.error('Gemini vision API error', err);
        throw new BadRequestException(`Gemini Vision API lỗi: ${res.status}`);
      }

      const data = await res.json() as any;
      return data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    } catch (err: any) {
      if (err.name === 'AbortError') {
        throw new BadRequestException('Gemini Vision API timeout sau 30 giây');
      }
      throw err;
    } finally {
      clearTimeout(timeout);
    }
  }

  /**
   * Parse JSON từ response Gemini (có thể có markdown fences).
   * Throw BadRequestException nếu không parse được.
   */
  private parseGeminiJSON(raw: string): any {
    // 1. Xóa markdown fences
    const cleaned = raw.replace(/```json|```/gi, '').trim();

    // 2. Extract bằng regex để lấy block JSON đầu tiên
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (!match) {
      this.logger.warn('Gemini response không chứa JSON hợp lệ', raw);
      throw new BadRequestException('Không thể phân tích phản hồi từ AI');
    }

    try {
      return JSON.parse(match[0]);
    } catch {
      this.logger.warn('JSON.parse thất bại', match[0]);
      throw new BadRequestException('Phản hồi AI không phải JSON hợp lệ');
    }
  }
}
