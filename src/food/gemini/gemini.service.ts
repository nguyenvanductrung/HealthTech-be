import {
  BadRequestException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as sharp from 'sharp';

import { DetectedIngredient } from '../entities/food-image-analysis.entity';
import { FoodService } from '../food.service';
import { Food as FoodEntity } from '../entities/food.entity';

// ─── System Prompts (Exact requested wording) ──────────────────────────────────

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

const FOOD_GENERATION_PROMPT = `Bạn là chuyên gia dinh dưỡng và ẩm thực Việt Nam.
Hãy phân tích món ăn/thực phẩm sau đây và sinh ra thông tin dinh dưỡng chi tiết.
Yêu cầu trả về định dạng JSON thuần, KHÔNG markdown (không bao gồm \`\`\`json và \`\`\`):

{
  "name": "Tên món ăn bằng tiếng Việt chuẩn chỉnh (ví dụ: Gà rán KFC)",
  "nameEn": "English name of the food (e.g. KFC Fried Chicken)",
  "categories": ["Processed"], 
  "brand": "KFC",
  "servingSize": 100,
  "servingUnit": "g",
  "calories": 290,
  "protein": 18.5,
  "carbs": 20.0,
  "fat": 15.5,
  "fiber": 0.5,
  "sugar": 0.2,
  "sodium": 580,
  "allergens": ["Gluten"],
  "cookingMethods": ["Fried"],
  "keywords": ["ga ran kfc", "ga ran", "fried chicken", "kfc"],
  "description": "Gà rán KFC có lớp vỏ ngoài giòn rụm từ bột chiên xù, thịt gà bên trong mềm và mọng nước. Món ăn này chứa hàm lượng calo, chất béo và sodium (natri) cao, nên được sử dụng hạn chế đối với chế độ ăn lành mạnh."
}

Hãy điều chỉnh các trường dữ liệu theo đúng thực tế dinh dưỡng của món ăn.
Lưu ý về các trường:
- categories: mảng chứa các giá trị nằm trong tập hợp: ["Meat", "Fish", "Vegetables", "Fruits", "Grains", "Dairy", "Nuts", "Legumes", "Spices", "Beverages", "Processed", "Other"].
- allergens: mảng chứa các tên tác nhân gây dị ứng bằng tiếng Anh như: "Gluten", "Egg", "Milk", "Peanuts", "Soy", "Fish", "Shellfish" hoặc rỗng nếu không có.
- cookingMethods: mảng chứa các giá trị nằm trong tập hợp: ["Raw", "Boiled", "Steamed", "Grilled", "Fried", "Baked", "StirFried", "SlowCooked", "Other"].
- brand: tên thương hiệu nếu có (ví dụ: KFC), nếu không có thương hiệu cụ thể thì để null.`;

// ─── Interfaces ──────────────────────────────────────────────────────────────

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
  ) { }

  // ===========================================================================
  // TÍNH NĂNG 1: Upload ảnh → nhận diện nguyên liệu
  // ===========================================================================

  /** Dùng sharp: resize max 1024px, jpeg, quality 80 */
  async resizeImage(buffer: Buffer): Promise<Buffer> {
    return sharp(buffer)
      .resize({
        width: 512,
        height: 512,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .jpeg({ quality: 75 })
      .toBuffer();
  }

  /** Convert buffer sang base64 data URI để lưu trực tiếp, không cần Cloudinary */
  bufferToDataUri(buffer: Buffer): string {
    const base64 = buffer.toString('base64');
    return `data:image/jpeg;base64,${base64}`;
  }

  /**
   * Convert buffer sang base64
   * Gọi Gemini với inline_data (mime_type: "image/jpeg", data: base64)
   * Parse JSON từ response với parseGeminiJSON()
   */
  async analyzeImageIngredients(imageBuffer: Buffer): Promise<{
    ingredients: DetectedIngredient[];
    mealSuggestions: string[];
  }> {
    const base64 = imageBuffer.toString('base64');
    const raw = await this.callGeminiVision(base64, IMAGE_ANALYSIS_PROMPT);
    const parsed = this.parseGeminiJSON(raw) as ImageAnalysisResult;

    return {
      ingredients: parsed.ingredients ?? [],
      mealSuggestions: parsed.mealSuggestions ?? [],
    };
  }

  /**
   * 1. resizeImage
   * 2. analyzeImageIngredients (gửi base64 trực tiếp cho Gemini)
   * 3. Tạo data URI từ buffer (thay thế Cloudinary)
   * 4. fuzzyMatchFoods từ FoodService → gán matchedFoodId
   * 5. saveAnalysisResult từ FoodService
   * 6. Return kết quả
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

    // 1. resizeImage
    const resizedBuffer = await this.resizeImage(file.buffer);

    // 2. Gửi base64 trực tiếp cho Gemini Vision API (không cần Cloudinary)
    const analysisResult = await this.analyzeImageIngredients(resizedBuffer);

    // 3. Tạo data URI để lưu vào DB làm preview
    const imageUrl = this.bufferToDataUri(resizedBuffer);

    const { ingredients, mealSuggestions } = analysisResult;

    // 4. fuzzyMatchFoods từ FoodService → gán matchedFoodId
    const ingredientNames = ingredients.map((ing) => ing.name);
    const matchMap = await this.foodService.fuzzyMatchFoods(ingredientNames);

    const enrichedIngredients: DetectedIngredient[] = ingredients.map((ing) => ({
      ...ing,
      matchedFoodId: matchMap.get(ing.name)?.id ?? undefined,
    }));

    const processingTimeMs = Date.now() - startTime;

    // 5. saveAnalysisResult từ FoodService
    const analysis = await this.foodService.saveAnalysisResult({
      userId,
      imageUrl,
      detectedIngredients: enrichedIngredients,
      rawAiResponse: analysisResult,
      processingTimeMs,
    });

    this.logger.log(
      `Image upload processed successfully in ${processingTimeMs}ms for user ${userId}`,
    );

    // 6. Return kết quả
    return {
      analysisId: analysis.id,
      imageUrl,
      detectedIngredients: enrichedIngredients,
      mealSuggestions,
      processingTimeMs,
    };
  }

  // ===========================================================================
  // TÍNH NĂNG 2: Tên món ăn → liệt kê nguyên liệu
  // ===========================================================================

  /**
   * Gọi Gemini text-only (không có ảnh)
   * Gửi prompt text yêu cầu phân tích tên món
   */
  async analyzeMealIngredients(
    mealName: string,
    notes?: string,
  ): Promise<{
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
  }> {
    const notePart = notes ? `\nGhi chú thêm: ${notes}` : '';
    const prompt = `${MEAL_ANALYSIS_PROMPT}\n\nTên món ăn cần chuẩn bị: ${mealName}${notePart}`;

    const raw = await this.callGeminiText(prompt);
    const parsed = this.parseGeminiJSON(raw) as MealAnalysisResult;

    return {
      mealName: parsed.mealName ?? mealName,
      ingredients: parsed.ingredients ?? [],
      servings: parsed.servings ?? 2,
      cookingTime: parsed.cookingTime ?? '30 phút',
      difficulty: parsed.difficulty ?? 'Trung bình',
    };
  }

  // ───────────────────────────────────────────────────────────────────────────
  // COMPATIBILITY FEATURE: Food Generation from Search fallback
  // ───────────────────────────────────────────────────────────────────────────

  async generateFoodFromAI(foodName: string): Promise<any> {
    const prompt = `${FOOD_GENERATION_PROMPT}\n\nTên món ăn/thực phẩm cần phân tích: ${foodName}`;

    try {
      const raw = await this.callGeminiText(prompt);
      const parsed = this.parseGeminiJSON(raw);

      return {
        name: parsed.name || foodName,
        nameEn: parsed.nameEn || null,
        categories: Array.isArray(parsed.categories) ? parsed.categories : ['Other'],
        brand: parsed.brand || null,
        servingSizes: [
          {
            size: parsed.servingSize || 100,
            unit: parsed.servingUnit || 'g',
            description: '1 phần ăn chuẩn',
          },
        ],
        servingSize: parsed.servingSize || 100,
        servingUnit: parsed.servingUnit || 'g',
        calories: Number(parsed.calories) || 0,
        protein: Number(parsed.protein) || 0,
        carbs: Number(parsed.carbs) || 0,
        fat: Number(parsed.fat) || 0,
        fiber: parsed.fiber !== undefined ? Number(parsed.fiber) : null,
        sugar: parsed.sugar !== undefined ? Number(parsed.sugar) : null,
        sodium: parsed.sodium !== undefined ? Number(parsed.sodium) : null,
        allergens: Array.isArray(parsed.allergens) ? parsed.allergens : [],
        cookingMethods: Array.isArray(parsed.cookingMethods) ? parsed.cookingMethods : [],
        keywords: Array.isArray(parsed.keywords) ? parsed.keywords : [foodName.toLowerCase()],
        description: parsed.description || `Thông tin dinh dưỡng của ${foodName} được phân tích tự động bởi AI.`,
        isVerified: true,
      };
    } catch (error: any) {
      this.logger.error(`Lỗi khi tạo thực phẩm bằng AI cho [${foodName}]:`, error.message || error);
      return null;
    }
  }

  // ===========================================================================
  // PRIVATE HELPERS
  // ===========================================================================

  /** Delay helper dùng cho retry backoff */
  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Helper dùng chung cho cả text và vision requests.
   * Tự động retry tối đa maxRetries lần khi gặp 429 (rate limit)
   * với exponential backoff: 2s → 4s → 8s
   */
  private async callGeminiWithRetry(
    url: string,
    body: object,
    label: string,
    maxRetries = 3,
  ): Promise<string> {
    let lastError: any;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 60_000);

      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: controller.signal,
        });

        clearTimeout(timeout);

        // 429 → đợi rồi thử lại với delay đủ lớn để qua rate-limit window
        if (res.status === 429) {
          const delays = [5_000, 15_000, 30_000]; // 5s → 15s → 30s
          const waitMs = delays[attempt - 1] ?? 30_000;
          this.logger.warn(
            `[${label}] Rate limited (429). Attempt ${attempt}/${maxRetries}. Waiting ${waitMs / 1000}s...`,
          );
          if (attempt < maxRetries) {
            await this.sleep(waitMs);
            continue;
          }
          throw new BadRequestException(
            'AI đang bận (quá giới hạn miễn phí). Vui lòng đợi 1 phút rồi thử lại.',
          );
        }

        if (!res.ok) {
          const errText = await res.text();
          this.logger.error(`[${label}] API error ${res.status}`, errText);
          throw new BadRequestException(
            `Gemini API lỗi: ${res.status}`,
          );
        }

        const data = (await res.json()) as any;
        return data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
      } catch (err: any) {
        clearTimeout(timeout);

        if (err.name === 'AbortError') {
          throw new BadRequestException('Gemini API timeout sau 60 giây');
        }
        // Rethrow nếu không phải lỗi tạm thời (chỉ retry 429)
        if (err instanceof BadRequestException) throw err;

        lastError = err;
        if (attempt < maxRetries) {
          this.logger.warn(
            `[${label}] Unexpected error attempt ${attempt}/${maxRetries}: ${err.message}`,
          );
          await this.sleep(2000 * attempt);
        }
      }
    }

    throw lastError ?? new BadRequestException('Gemini API không phản hồi sau nhiều lần thử');
  }

  /**
   * Gọi Gemini API với text-only content.
   * Timeout 60s, retry 3 lần khi gặp 429.
   */
  private async callGeminiText(prompt: string): Promise<string> {
    const apiKey = this.configService.get<string>('GEMINI_API_KEY');
    if (!apiKey) {
      throw new BadRequestException('Gemini API key is not configured');
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;
    const body = {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { 
        temperature: 0.1, 
        maxOutputTokens: 8192, 
        responseMimeType: 'application/json' 
      },
    };

    return this.callGeminiWithRetry(url, body, 'GeminiText');
  }

  /**
   * Gọi Gemini Vision API với ảnh base64 inline + text prompt.
   * Timeout 60s, retry 3 lần khi gặp 429.
   */
  private async callGeminiVision(
    base64: string,
    prompt: string,
  ): Promise<string> {
    const apiKey = this.configService.get<string>('GEMINI_API_KEY');
    if (!apiKey) {
      throw new BadRequestException('Gemini API key is not configured');
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;
    const body = {
      contents: [
        {
          parts: [
            { inline_data: { mime_type: 'image/jpeg', data: base64 } },
            { text: prompt },
          ],
        },
      ],
      generationConfig: { 
        temperature: 0.1, 
        maxOutputTokens: 8192, 
        responseMimeType: 'application/json' 
      },
    };

    return this.callGeminiWithRetry(url, body, 'GeminiVision');
  }

  /**
   * Clean markdown fences: raw.replace(/```json|```/gi, '').trim()
   * Extract bằng regex /\{[\s\S]*\}/
   * JSON.parse → throw BadRequestException nếu fail
   */
  private parseGeminiJSON(raw: string): any {
    const cleaned = raw.replace(/```json|```/gi, '').trim();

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
