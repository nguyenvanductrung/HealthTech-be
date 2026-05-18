# Food Module — Tổng kết những gì đã xây dựng

> **Ngày thực hiện:** 18/05/2026  
> **Phạm vi:** Backend (NestJS + TypeORM + PostgreSQL) & Frontend (Next.js 14 + React Query + Tailwind)

---

## 1. Backend — `src/food/`

### 1.1 Entities (Database Tables)

| File | Bảng | Mô tả |
|------|------|-------|
| `entities/food.entity.ts` | `foods` | Từ điển thực phẩm. Macronutrients cột riêng, micronutrients JSONB, servingSizes JSONB. **Không có barcode.** |
| `entities/user-food-preference.entity.ts` | `user_food_preferences` | Sở thích cá nhân (Liked / Disliked / Allergic). Unique index `[userId, foodId]`. |
| `entities/pantry-food.entity.ts` | `available_foods` | Tủ lạnh cá nhân. ManyToOne → Food. |
| `entities/food-image-analysis.entity.ts` | `food_image_analyses` | Lưu kết quả phân tích ảnh từ Gemini AI. Status enum: `pending / confirmed / rejected`. JSONB cho `detectedIngredients`, `confirmedIngredients`, `rawAiResponse`. |

#### Cấu trúc bảng `food_image_analyses`
```sql
id, userId, imageUrl (text), rawAiResponse (jsonb),
detectedIngredients (jsonb default '[]'),
confirmedIngredients (jsonb nullable),
status (varchar default 'pending'),
errorMessage, processingTimeMs, createdAt, updatedAt
```

### 1.2 Migration thủ công

**File:** `src/migrations/20260518111238_AddFoodImageAnalysisTable.ts`

- `up()`:
  - `CREATE TABLE food_image_analyses` với đúng columns
  - `CREATE INDEX idx_food_image_analyses_userId`
  - `ALTER TABLE foods DROP COLUMN IF EXISTS barcode`
- `down()`:
  - `DROP TABLE IF EXISTS food_image_analyses`
  - `ALTER TABLE foods ADD COLUMN barcode VARCHAR(255)`

### 1.3 DTOs (`src/food/dto/`)

| File | Mục đích |
|------|---------|
| `create-food.dto.ts` | Tạo thực phẩm. Nested `ServingSizeDto` + `MicronutrientsDto`. Không có `barcode`. |
| `update-food.dto.ts` | `PartialType(CreateFoodDto)` |
| `food-search.dto.ts` | Tìm kiếm + phân trang. `@Type(() => Number)` cho page/limit. `sortOrder: 'ASC' \| 'DESC'`. |
| `create-food-preference.dto.ts` | Enum `FoodPreferenceType`: `Liked / Disliked / Allergic`. |
| `update-food-preference.dto.ts` | `PartialType(CreateFoodPreferenceDto)` |
| `create-pantry-food.dto.ts` | `foodId`, `quantity` (`@Min(0)`), `unit`, `notes?` |
| `update-pantry-food.dto.ts` | `PartialType(CreatePantryFoodDto)` |
| `analyze-food-image.dto.ts` | Upload ảnh — chỉ có `notes?` (data chính là multipart file) |
| `analyze-meal-name.dto.ts` | `mealName` (`@MinLength(2) @MaxLength(100)`), `notes?` |
| `confirm-image-analysis.dto.ts` | `analysisId` + nested `ConfirmedIngredientDto[]` |

### 1.4 FoodService (`src/food/food.service.ts`)

22 methods chia 4 nhóm:

#### FOOD CRUD
- `createFood` / `findAllFoods` (phân trang + sort) / `findFoodById` / `updateFood` / `softDeleteFood` (set `isDeleted=true`)

#### SEARCH
- `searchFoods` — QueryBuilder với `ILIKE` trên name/nameEn, `ANY` operator cho keywords array, filter category
- `getFoodsByCategory` — filter bằng `ANY(food.categories)`
- `fuzzyMatchFoods(names[])` — Input mảng tên, trả `Map<string, Food | null>` dùng cho AI matching

#### PREFERENCES
- `createOrUpdatePreference` (upsert logic)
- `getPreferences` / `getPreferenceByFoodId` / `updatePreference` / `deletePreference`
- `getFoodsByPreferenceType` — lọc theo `Liked / Disliked / Allergic`

#### PANTRY
- `addToPantry` / `getPantry` (JOIN với food) / `getPantryItemById`
- `updatePantryItem` / `removeFromPantry`
- `bulkAddToPantry` — `Promise.all` insert song song (dùng trong flow confirm AI)

#### IMAGE ANALYSIS
- `saveAnalysisResult` — lưu kết quả vào `food_image_analyses`
- `getAnalysisById` — validate ownership (throw `ForbiddenException` nếu sai userId)
- `confirmAnalysis` — validate → map → `bulkAddToPantry` → update status `confirmed`
- `getAnalysisHistory` — phân trang
- `deleteAnalysis`

### 1.5 GeminiService (`src/food/gemini/gemini.service.ts`)

**Không dùng SDK, chỉ dùng `fetch` thuần Node 18+. Không cài package ngoài `sharp`.**

#### Tính năng 1: Phân tích ảnh
```
file.buffer
  → resizeImage()         [sharp: max 1024px, jpeg quality 80]
  → Promise.all([
      analyzeImageIngredients(),   ← Gemini Vision (base64 inline_data)
      uploadToCloudinary()         ← SHA1 signature + fetch FormData
    ])
  → fuzzyMatchFoods()     ← gán matchedFoodId
  → saveAnalysisResult()
  → return { analysisId, imageUrl, detectedIngredients, mealSuggestions, processingTimeMs }
```

#### Tính năng 2: Phân tích tên món ăn
```
mealName + notes
  → callGeminiText(prompt)
  → parseGeminiJSON()
  → return { mealName, ingredients[], servings, cookingTime, difficulty }
```

#### System Prompts
- **Ảnh:** Trả về `{ ingredients: [{ name, nameEn, estimatedQuantity, unit, confidence, category }], mealSuggestions[] }`
- **Tên món:** Trả về `{ mealName, servings, cookingTime, difficulty, ingredients: [{ name, nameEn, quantity, unit, isOptional, category, note }] }`

#### Private Helpers
- `callGeminiText(prompt)` — text-only, timeout 30s bằng `AbortController`
- `callGeminiVision(base64, prompt)` — với `inline_data`, `temperature: 0.1, maxOutputTokens: 1500`
- `parseGeminiJSON(raw)` — strip markdown fences → regex extract `{...}` → `JSON.parse`

#### Env vars cần thiết
```env
GEMINI_API_KEY=
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
```

### 1.6 FoodController (`src/food/food.controller.ts`)

**26 routes**, toàn bộ dùng `@UseGuards(JwtAuthGuard)`, admin routes thêm `@Roles(Role.SystemAdmin)`.

| Nhóm | Endpoints |
|------|-----------|
| **CRUD** | `POST /foods`, `GET /foods`, `GET /foods/search`, `GET /foods/category/:cat`, `GET /foods/:id`, `PATCH /foods/:id`, `DELETE /foods/:id` |
| **Preferences** | `POST/GET /foods/preferences`, `GET /foods/preferences/foods?type=`, `GET/PATCH/DELETE /foods/preferences/:foodId` |
| **Pantry** | `POST/GET /foods/pantry`, `GET/PATCH/DELETE /foods/pantry/:id` |
| **Image Analysis** | `POST /foods/image/analyze` (multipart), `POST /foods/image/confirm/:id`, `GET /foods/image/history`, `DELETE /foods/image/:id` |
| **Meal Analysis** | `POST /foods/meal/analyze` |

> ⚠️ **Quan trọng:** Route cụ thể (`/preferences`, `/pantry`, `/image`, `/meal`) được khai báo **trước** `:id` để tránh conflict.

#### Decorator tạo mới
**`src/auth/decorators/current-user.decorator.ts`** — `@CurrentUser()` lấy `request.user` từ JWT payload.

### 1.7 FoodModule (`src/food/food.module.ts`)

```typescript
imports: [
  ConfigModule,
  TypeOrmModule.forFeature([Food, UserFoodPreference, PantryFood, FoodImageAnalysis]),
  HttpModule,           // @nestjs/axios
  MulterModule.register({
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter: (req, file, cb) => cb(null, ['image/jpeg','image/png','image/webp'].includes(file.mimetype))
  }),
],
controllers: [FoodController],
providers:   [FoodService, GeminiService],
exports:     [FoodService, GeminiService],
```

### 1.8 Migration Database

**`src/migrations/20260518111238_AddFoodImageAnalysisTable.ts`** — Dùng `queryRunner.query()` cho từng câu SQL.

---

## 2. Frontend — `nutriwise-fe`

### 2.1 Packages đã cài thêm
```bash
npm install @tanstack/react-query    # React Query v5
npm install react-dropzone           # Drag & drop upload
npm install @nestjs/axios axios      # (phía backend)
npm install sharp @types/sharp       # Image resize (phía backend)
```

### 2.2 Types (`types/food.types.ts`)

Interfaces mới thêm vào (re-export types cũ từ `food.ts` để không break):

| Interface | Mô tả |
|-----------|-------|
| `ServingSize` | `{ size, unit, description? }` |
| `Micronutrients` | 20 vi chất, tất cả optional |
| `FoodPreference` | `type: 'Liked' \| 'Disliked' \| 'Allergic'` |
| `PantryFood` | Tủ lạnh, có `food?` relation |
| `DetectedIngredient` | Từ Gemini Vision — có `matchedFoodId?` |
| `ConfirmedIngredient` | Đã xác nhận trước khi lưu |
| `ImageAnalysisResult` | Response của `POST /foods/image/analyze` |
| `ConfirmResult` | Response của confirm — `{ analysis, addedToPantry }` |
| `MealIngredient` | Nguyên liệu của món ăn — có `isOptional`, `note` |
| `MealAnalysisResult` | Response của `POST /foods/meal/analyze` |
| `FoodListResponse` | `{ data, total, page, limit }` |

### 2.3 API Client (`lib/api/food.api.ts`)

15 functions gọi qua proxy `/api` (Next.js route → backend), `withCredentials: true` để tự gắn cookie NextAuth.

| Nhóm | Functions |
|------|-----------|
| Foods | `searchFoods`, `getFoodById`, `getFoodsByCategory` |
| Preferences | `createPreference`, `getPreferences`, `updatePreference`, `deletePreference` |
| Pantry | `addToPantry`, `getPantry`, `updatePantryItem`, `removeFromPantry`, `bulkAddToPantry` |
| Image | `analyzeImage` (FormData), `confirmAnalysis`, `getAnalysisHistory`, `deleteAnalysis` |
| Meal | `analyzeMealName` |

### 2.4 React Query Hooks (`hooks/useFood.ts`)

#### Query hooks (5)
- `useFoodSearch(params)` — staleTime 2 phút
- `useFoodById(id)` — staleTime 5 phút, enabled `!!id`
- `useFoodsByCategory(cat)` — staleTime 5 phút
- `usePantry()` — staleTime 30 giây (cập nhật thường xuyên)
- `useAnalysisHistory(page, limit)` — staleTime 1 phút

#### Mutation hooks (8)
- `useAddToPantry` — invalidate `pantry`
- `useRemoveFromPantry` — invalidate `pantry`
- `useAnalyzeImage` — invalidate `analysis-history`
- `useAnalyzeMealName`
- `useConfirmAnalysis` — invalidate `pantry` + `analysis-history`
- `useCreatePreference` — invalidate `preferences`
- `useUpdatePreference` — invalidate `preferences`
- `useDeletePreference` — invalidate `preferences`

### 2.5 ReactQueryProvider (`lib/providers/react-query.provider.tsx`)

Wrap toàn bộ app trong `app/layout.tsx`:
```tsx
<ReactQueryProvider>
  <SessionProvider>
    <LoginModalProvider>...</LoginModalProvider>
  </SessionProvider>
</ReactQueryProvider>
```

### 2.6 UI Components

#### `components/food/ImageAnalysisTab.tsx`
- Layout 2 cột (desktop) / 1 cột (mobile)
- State trung tâm: `analysisResult`, `isAnalyzing`, `selectedIndices`, `ingredients` (mutable cho inline edit)
- Auto-select ingredients có `matchedFoodId`

#### `components/food/ImageUploadZone.tsx`
- Drag & drop (`react-dropzone`): accept JPG/PNG/WebP, max 10MB
- Camera button: `<input capture="environment">`
- Preview ảnh sau khi chọn
- Loading skeleton (3 lines animate-pulse)

#### `components/food/AnalysisResult.tsx`
- Header: tổng số nguyên liệu + processing time
- `IngredientCard`: checkbox, tên VN+EN, inline edit qty/unit, category badge (màu theo loại), confidence progress bar, badge DB/chưa có
- Meal suggestions chips
- Toolbar: Chọn tất cả / Bỏ chọn
- CTA: "Thêm vào tủ lạnh (X món)"

#### `components/food/MealAnalysisTab.tsx`
- Tích hợp `useAnalyzeMealName` + `usePantry` cho cross-check
- Auto-select những ingredient CHƯA có trong tủ lạnh
- Chuyển đổi `MealIngredient[]` → `DetectedIngredient[]` để dùng chung `ConfirmAddToPantryModal`

#### `components/food/MealSearchSection.tsx`
- Input tên món + notes
- 9 popular meal chips: Phở bò, Bún bò Huế, Cơm tấm, Bánh mì, Cá kho tộ, Canh chua, Thịt kho hột vịt, Gỏi cuốn, Bún riêu
- Enter key submit

#### `components/food/MealAnalysisResult.tsx`
- Header: tên món, thời gian nấu, độ khó (badge màu), số người
- Chia 2 nhóm: **Nguyên liệu chính** (`isOptional=false`) / **Nguyên liệu phụ** (`isOptional=true`)
- `IngredientRow`: badge "Đã có trong tủ lạnh" / "Có trong DB" / "Thêm thủ công"
- Staggered animation `fadeSlideIn` (delay `40ms × index`)
- Toolbar: "Chọn cần mua" / "Chọn tất cả" / "Bỏ chọn"

#### `components/food/shared/ConfirmAddToPantryModal.tsx` ⭐ Component dùng chung

Dùng chung cho **cả 2 flow**:

| Điều kiện | Logic |
|-----------|-------|
| `analysisId >= 0` | Gọi `confirmAnalysis(analysisId, items)` |
| Không có `analysisId` | Gọi `addSingle` song song qua `Promise.all` cho từng item có `foodId` |

UI:
- Select đơn vị (`g, kg, ml, l, piece, tbsp, tsp`) thay vì text input
- Staggered animation `35ms × index`
- Badge "? Chưa khớp — sẽ bỏ qua" cho item không có `foodId`
- Toast inline success/error
- `onSuccess(PantryFood[])` để parent invalidate query

### 2.7 FoodTabs — 4 tabs
```
📚 Thư viện đồ ăn  |  🏠 Tủ đồ của tôi  |  📸 Phân tích ảnh  |  🍜 Phân tích món ăn
```

### 2.8 Global CSS (`app/globals.css`)
```css
@keyframes fadeSlideIn {
  from { opacity: 0; transform: translateY(8px); }
  to   { opacity: 1; transform: translateY(0); }
}
```

---

## 3. Luồng hoạt động tổng thể

### Flow 1: Upload ảnh → Phân tích → Tủ lạnh
```
User upload ảnh
  → ImageUploadZone → POST /foods/image/analyze
  → GeminiService.processImageUpload():
      resizeImage (sharp) + analyzeImageIngredients (Gemini Vision) + uploadToCloudinary
      + fuzzyMatchFoods + saveAnalysisResult
  → AnalysisResult hiển thị (auto-select matched)
  → ConfirmAddToPantryModal
  → confirmAnalysis → bulkAddToPantry → status='confirmed'
  → Pantry query invalidate → tủ lạnh cập nhật ngay
```

### Flow 2: Tên món ăn → Nguyên liệu → Tủ lạnh
```
User nhập "Phở bò"
  → MealSearchSection → POST /foods/meal/analyze
  → GeminiService.analyzeMealIngredients (Gemini text)
  + fuzzyMatchFoods (gán matchedFoodId)
  → MealAnalysisResult cross-check với usePantry()
  → Auto-select những món CHƯA có trong tủ lạnh
  → ConfirmAddToPantryModal (không có analysisId)
  → bulkAddToPantry (Promise.all)
  → Pantry query invalidate
```

---

## 4. Ghi chú kỹ thuật

- **TypeORM `synchronize: true`** đang bật → entity mới tự tạo bảng khi server restart, không cần chạy migration thủ công trong dev.
- **Migration file** đã tạo sẵn để dùng khi tắt `synchronize` lên production.
- **Gemini API** gọi trực tiếp qua `fetch` không qua SDK → nhẹ hơn, không cần cài `@google/generative-ai`.
- **Cloudinary upload** dùng `crypto.createHash('sha1')` để ký signature — không cần SDK Cloudinary.
- **Route ordering** trong NestJS controller: `/preferences`, `/pantry`, `/image`, `/meal` phải đứng trước `/:id`.
- **React Query staleTime** được tối chỉnh: pantry 30s (thay đổi nhiều), food detail 5 phút (ít thay đổi).
