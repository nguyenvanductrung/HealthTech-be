# Tài liệu Kiến trúc & Luồng chạy Code Module Thực phẩm (Food Module)

Tài liệu này trình bày chi tiết luồng xử lý dữ liệu từ Giao diện người dùng (Frontend - Next.js) qua API Gateway (Next.js Proxy), tới tầng Nghiệp vụ (Backend - NestJS), Tích hợp Trí tuệ nhân tạo (Google Gemini) và lưu trữ Cơ sở dữ liệu (PostgreSQL - TypeORM).

---

## 🗺️ Sơ đồ Kiến trúc Tổng quan (E2E System Flow)

```mermaid
sequenceDiagram
    autonumber
    actor User as Người dùng (Browser)
    participant FE as Next.js Frontend (React)
    participant Proxy as Next.js Proxy Router
    participant BE as NestJS Backend
    participant Gemini as Google Gemini API
    participant DB as PostgreSQL (TypeORM)

    %% Flow 1: Search & AI Generation
    Note over User, DB: LUỒNG 1: TÌM KIẾM & SINH THỰC PHẨM BẰNG AI
    User->>FE: Nhập từ khóa tìm kiếm (vd: "Gà rán KFC")
    FE->>Proxy: GET /api/foods/search?query=...&forceAI=true
    Proxy->>BE: GET /foods/search?query=...&forceAI=true (Bearer JWT)
    alt forceAI = true
        BE->>Gemini: Gửi Prompt phân tích thành phần dinh dưỡng chi tiết
        Gemini-->>BE: Trả về JSON thuần (Calo, Protein, Carbs, Fat, Allergens...)
        BE->>DB: Kiểm tra trùng lặp & Lưu thực phẩm mới vào DB
        DB-->>BE: Trả về bản ghi thực phẩm đã lưu với ID mới
    else forceAI = false
        BE->>DB: Thực hiện truy vấn SQL (ILIKE name/nameEn/keywords)
        DB-->>BE: Trả về danh sách kết quả phù hợp từ DB
    end
    BE-->>Proxy: Trả về { data: Food[], total: X }
    Proxy-->>FE: Trả về JSON kết quả tìm kiếm
    FE-->>User: Hiển thị danh sách card Thực phẩm & giá trị dinh dưỡng
```

---

## 🗄️ 1. Mô hình Dữ liệu (Database Schema Entities)

Backend sử dụng TypeORM để ánh xạ các bảng PostgreSQL. Module thực phẩm bao gồm 4 thực thể chính:

### 1.1. Thực thể Thực phẩm ([Food](file:///d:/project%20test/nutriwise-backend/src/food/entities/food.entity.ts))
Quản lý thông tin và giá trị dinh dưỡng của thực phẩm:
- `id` (int, Primary Key)
- `name` (varchar): Tên tiếng Việt.
- `nameEn` (varchar, nullable): Tên tiếng Anh.
- `categories` (text array): Danh mục nhóm thức ăn (ví dụ: `["Meat", "Processed"]`).
- `brand` (varchar, nullable): Thương hiệu (ví dụ: `KFC`).
- `servingSizes` (jsonb): Mảng các khẩu phần định lượng sẵn (ví dụ: `[{ "size": 100, "unit": "g" }]`).
- `servingSize` (float): Kích thước khẩu phần chuẩn (mặc định `100`).
- `servingUnit` (varchar): Đơn vị khẩu phần chuẩn (mặc định `'g'`).
- `calories` (float): Hàm lượng năng lượng (kcal).
- `protein`, `carbs`, `fat` (float): Nhóm dinh dưỡng đại lượng.
- `fiber`, `sugar`, `sodium` (float, nullable): Chất xơ, đường, muối.
- `micronutrients` (jsonb, nullable): Nhóm vi chất (vitamin, khoáng chất).
- `allergens` (text array): Các chất gây dị ứng.
- `cookingMethods` (text array): Phương pháp chế biến.
- `keywords` (text array): Từ khóa phục vụ tìm kiếm.
- `isVerified` (boolean): Đã xác thực thông tin.
- `isDeleted` (boolean): Soft delete flag.

### 1.2. Thực thể Tủ đồ cá nhân ([PantryFood](file:///d:/project%20test/nutriwise-backend/src/food/entities/pantry-food.entity.ts))
Quản lý các nguyên liệu/thực phẩm người dùng đang có sẵn:
- `id` (int, Primary Key)
- `userId` (int): Liên kết bảng `User`.
- `foodId` (int): Liên kết bảng `Food`.
- `amount` (float): Số lượng.
- `expirationDate` (timestamp, nullable): Ngày hết hạn.

### 1.3. Thực thể Sở thích Thực phẩm ([UserFoodPreference](file:///d:/project%20test/nutriwise-backend/src/food/entities/user-food-preference.entity.ts))
Lưu trữ các thực phẩm người dùng thích (favorite) hoặc dị ứng/cấm kỵ (disliked/allergy):
- `id` (int, Primary Key)
- `userId` (int), `foodId` (int)
- `type` (enum): `LIKE` (Yêu thích) | `DISLIKE` (Không thích) | `ALLERGY` (Dị ứng).

---

## 🔄 2. Luồng chạy Code chi tiết của từng Chức năng

---

### Luồng 2.1: Tìm kiếm thực phẩm thường & Phân trang (Standard Search)

Luồng này xử lý khi người dùng nhập từ khóa tìm kiếm trên màn hình thực phẩm mà không ép buộc sử dụng AI.

```mermaid
graph TD
    A[Giao diện: Nhập từ khóa & Submit] -->|Kích hoạt handleSearch| B[FE: Cập nhật state searchParams & searchTrigger]
    B -->|useEffect kích hoạt| C[FE Hook: useAxios gọi /foods/search?query=...]
    C -->|Next.js API Route| D[Proxy: app/api/foods/search/route.ts]
    D -->|Chèn Authorization Header Bearer JWT| E[BE Controller: FoodController.search]
    E -->|Gọi FoodService.searchFoods| F[BE Service: Xây dựng TypeORM QueryBuilder]
    F -->|Thực hiện SQL query với ILIKE và Category Filter| G[(PostgreSQL DB)]
    G -->|Trả về Food[] và total| F
    F -->|Trả về JSON| E
    E -->|NextResponse| D
    D -->|JSON| C
    C -->|rawData| H[FE: Normalize dữ liệu và render FoodCard]
```

#### Chi tiết Code Flow:
1. **Frontend (UI Interaction):**
   - File: [FoodSearch.tsx](file:///d:/project%20test/nutriwise-fe/components/food/FoodSearch.tsx)
   - Người dùng nhập từ khóa (ví dụ: `"gà"`) và bấm nút Tìm kiếm.
   - Hàm `handleSearch` được kích hoạt, tiến hành cập nhật state:
     ```typescript
     setSearchParams(prev => ({
       ...prev,
       query,
       page: 1,
       searchTrigger: Date.now()
     }));
     ```
   - Hook `useEffect` lắng nghe sự thay đổi của `searchParams` và tự động thực thi hàm `executeSearch` truyền vào URL `/foods/search?query=gà&page=1&limit=12`.

2. **Next.js API Gateway (Proxy Layer):**
   - File: [app/api/foods/search/route.ts](file:///d:/project%20test/nutriwise-fe/app/api/foods/search/route.ts)
   - Route Handler bắt request `GET`, trích xuất chuỗi query string:
     ```typescript
     const queryString = request.nextUrl.search;
     return callBackendWithAuth(request, `${API_ENDPOINTS.FOODS}/search${queryString}`);
     ```
   - Hàm helper `callBackendWithAuth` lấy cookie session của NextAuth để trích xuất JWT Token, tự động thêm Header `Authorization: Bearer <Token>` rồi chuyển tiếp request tới backend NestJS (`http://localhost:3001/foods/search`).

3. **Backend NestJS (Controller & Service):**
   - File: [food.controller.ts](file:///d:/project%20test/nutriwise-backend/src/food/food.controller.ts)
   - Hàm `@Get('search')` chặn request:
     ```typescript
     async search(@Query() dto: FoodSearchDto) {
       return await this.foodService.searchFoods(dto);
     }
     ```
   - File: [food.service.ts](file:///d:/project%20test/nutriwise-backend/src/food/food.service.ts)
   - Hàm `searchFoods(dto)` xây dựng một `QueryBuilder` động của TypeORM:
     - Nếu có `query`, áp dụng `AND (food.name ILIKE :q OR food.nameEn ILIKE :q OR :q = ANY(food.keywords))`.
     - Nếu có `categories` (danh mục), áp dụng lọc thông qua overlap mảng trong Postgres: `:category = ANY(food.categories)`.
     - Áp dụng phân trang bằng `skip((page - 1) * limit)` và `take(limit)`.
   - Kết quả trả về từ DB dưới dạng `{ data: Food[], total: number }`.

4. **Render UI:**
   - Dữ liệu trả về từ backend đi ngược lại qua Next.js Proxy, React Query nhận dữ liệu và map ra danh sách component [FoodCard.tsx](file:///d:/project%20test/nutriwise-fe/components/food/FoodCard.tsx) trên màn hình.

---

### Luồng 2.2: Yêu cầu AI tạo mới thực phẩm (`forceAI = true`)

Khi tìm kiếm thực phẩm trong DB không ra kết quả (ví dụ món mới: "Bánh mì muối ớt"), người dùng bấm nút *"Yêu cầu AI tạo mới thực phẩm"*.

```mermaid
graph TD
    A[FE: Bấm nút Yêu cầu AI tạo mới] -->|handleSearch với forceAI = true| B[FE: Cập nhật state forceAI: true]
    B -->|useEffect kích hoạt| C[Proxy: Chuyển tiếp với tham số forceAI=true]
    C -->|BE Controller| D[BE Controller: Phát hiện forceAI=true]
    D -->|Gọi GeminiService.generateFoodFromAI| E[BE Service: geminiService.generateFoodFromAI]
    E -->|Gửi Prompt chuẩn hóa JSON| F[Google Gemini Flash API]
    F -->|Trả về JSON chứa dữ liệu dinh dưỡng chi tiết| E
    E -->|Parse JSON & Chuẩn hóa khớp thực thể Food| D
    D -->|Kiểm tra DB bằng findFoodByName| G{Món ăn đã tồn tại?}
    G -->|Chưa có| H[BE Service: foodService.createFood]
    H -->|Insert SQL| I[(Database PostgreSQL)]
    G -->|Đã có| J[Lấy thông tin món có sẵn]
    J --> K[BE: Trả về kết quả { data: [food], total: 1 }]
    I --> K
    K -->|NextResponse| L[FE: Hiển thị card thực phẩm được AI tự động tính toán dinh dưỡng cực chuẩn]
```

#### Chi tiết Code Flow:
1. **Frontend:**
   - Khi click nút "Yêu cầu AI tạo mới thực phẩm", hàm `handleSearch(query, categories, true)` được kích hoạt.
   - Thêm tham số `forceAI=true` vào URL gọi API `/foods/search?query=...&forceAI=true`.

2. **Backend Controller Interception:**
   - File: [food.controller.ts](file:///d:/project%20test/nutriwise-backend/src/food/food.controller.ts)
   - Hàm `search` kiểm tra điều kiện kích hoạt AI:
     ```typescript
     const isForceAI = dto.forceAI === true || dto.forceAI === 'true';
     if (isForceAI && dto.query) {
       const aiFoodData = await this.geminiService.generateFoodFromAI(dto.query);
       if (aiFoodData) {
         let food = await this.foodService.findFoodByName(aiFoodData.name);
         if (!food) {
           food = await this.foodService.createFood(aiFoodData);
         }
         return { data: [food], total: 1 };
       }
     }
     ```

3. **AI Generation (Gemini Service):**
   - File: [gemini.service.ts](file:///d:/project%20test/nutriwise-backend/src/food/gemini/gemini.service.ts)
   - Tham chiếu prompt `FOOD_GENERATION_PROMPT`, đây là prompt cấu hình hệ thống hướng dẫn Gemini phân tích món ăn theo thói quen dinh dưỡng Việt Nam, trả về đúng định dạng cấu trúc JSON chi tiết.
   - Gọi API Gemini Flash:
     ```typescript
     const raw = await this.callGeminiText(prompt);
     const parsed = this.parseGeminiJSON(raw);
     ```
   - Chuẩn hóa dữ liệu trả về từ Gemini để khớp với schema của Postgres (đảm bảo các trường số học như `calories`, `protein`, `carbs`, `fat` luôn được parse về kiểu `Number`, các mảng như `categories`, `allergens`, `cookingMethods` luôn ở dạng mảng chuẩn chỉnh, tránh null gây lỗi DB).

4. **Lưu trữ CSDL & Phản hồi:**
   - Thực hiện kiểm tra trùng tên bằng hàm `foodService.findFoodByName(aiFoodData.name)`.
   - Nếu thực phẩm này chưa từng có trong hệ thống, thực hiện tạo mới:
     ```typescript
     await this.foodService.createFood(aiFoodData);
     ```
   - Trả dữ liệu thực phẩm mới này ngược về FE dưới dạng mảng 1 phần tử. Giao diện ngay lập tức cập nhật và kết thúc trạng thái loading.

---

### Luồng 2.3: Phân tích hình ảnh thực phẩm bằng AI (Food Image Analysis)

Người dùng tải lên một bức ảnh chụp đồ ăn (ví dụ: mâm cơm gia đình), hệ thống tự động nhận diện danh sách nguyên liệu có trong ảnh, ánh xạ với cơ sở dữ liệu và cho phép ghi nhận nguyên liệu đó vào tủ đồ cá nhân.

```mermaid
graph TD
    A[FE: Upload ảnh bằng ImageUploadZone] -->|Kích hoạt handleUpload| B[FE Hook: Gọi POST /api/foods/image/analyze]
    B -->|FormData chứa file ảnh| C[Proxy: Chuyển tiếp Request]
    C -->|BE Controller: UploadedFile| D[BE Controller: FoodController.analyzeImage]
    D -->|Gọi GeminiService.processImageUpload| E[BE Service: xử lý logic ảnh]
    E -->|Sharp: resize ảnh giảm kích thước tối ưu| F[BE Service: resizeImage]
    F -->|Gọi Gemini Vision API dạng Base64| G[Google Gemini API]
    G -->|Trả về danh sách nguyên liệu và calo ước tính| E
    E -->|Lưu ảnh dạng Data URL vào DB| H[(PostgreSQL)]
    E -->|Gọi FoodService.fuzzyMatchFoods| I[BE Service: Fuzzy Match với cơ sở dữ liệu]
    I -->|Ánh xạ tên nguyên liệu với ID thực phẩm trong DB| E
    E --> J[Lưu bản ghi FoodImageAnalysis]
    J --> K[BE: Trả về chi tiết kết quả phân tích kèm matchedFoodId]
    K --> L[FE: Hiển thị giao diện so khớp nguyên liệu & nút Xác nhận]
```

#### Chi tiết Code Flow:
1. **Frontend Upload:**
   - File: [ImageUploadZone.tsx](file:///d:/project%20test/nutriwise-fe/components/food/ImageUploadZone.tsx)
   - Sử dụng thư viện Drag and Drop để người dùng kéo thả ảnh. Khi nhận file ảnh, gọi API:
     - Endpoint: `POST /api/foods/image/analyze`
     - Payload: `FormData` chứa file ảnh gốc.

2. **Backend Image Processing & Gemini Vision:**
   - File: [food.controller.ts](file:///d:/project%20test/nutriwise-backend/src/food/food.controller.ts)
   - Hàm `analyzeImage` sử dụng NestJS `FileInterceptor` để đón file upload.
   - File: [gemini.service.ts](file:///d:/project%20test/nutriwise-backend/src/food/gemini/gemini.service.ts)
   - Hàm `processImageUpload` thực thi chuỗi logic sau:
     1. **Resize ảnh tối ưu:** Sử dụng `sharp` để nén ảnh về dạng JPEG kích thước tối đa 1024x1024 pixel giúp tiết kiệm băng thông và tối ưu chi phí phân tích AI.
     2. **Phân tích hình ảnh:** Chuyển đổi buffer ảnh đã nén sang chuỗi Base64 và gửi request trực tiếp tới Gemini Vision API cùng prompt chỉ thị nhận diện nguyên liệu.
     3. **Lưu trữ ảnh nội bộ:** Trực tiếp mã hóa buffer thành dạng Data URL (`data:image/jpeg;base64,...`) lưu thẳng vào CSDL làm minh chứng (Free tier, không cần hệ thống lưu trữ Cloud đắt đỏ).
     4. **Fuzzy Match (So khớp thông minh):** Lấy danh sách nguyên liệu thô AI vừa nhận diện được, chạy hàm `fuzzyMatchFoods(ingredientNames)` trong `FoodService` để tìm kiếm các thực phẩm trùng khớp gần nhất trong Database bằng câu lệnh `ILIKE` trong postgres.
     5. **Lưu bản ghi phân tích:** Lưu trữ toàn bộ kết quả phân tích tạm thời vào bảng `food_image_analysis` của người dùng.

3. **Render UI & Xác nhận (Confirm Flow):**
   - File: [AnalysisResult.tsx](file:///d:/project%20test/nutriwise-fe/components/food/AnalysisResult.tsx)
   - Hiển thị danh sách các nguyên liệu kèm trạng thái so khớp (nếu khớp được món trong DB sẽ hiện nút *"Thêm vào tủ đồ"*, nếu không khớp sẽ cho phép người dùng tự tay so khớp lại hoặc thêm thủ công).
   - Khi bấm **"Xác nhận thực phẩm"**, FE gọi API `POST /api/foods/image/confirm/:id` gửi kèm danh sách ID nguyên liệu đã so khớp để chính thức đưa chúng vào kho tủ đồ cá nhân (`PantryFood`) của người dùng.

---

### Luồng 2.4: Phân tích món ăn từ tên món (Meal Analysis)

Người dùng nhập tên một món ăn phức tạp (ví dụ: "Phở bò sốt vang"), hệ thống tự động bóc tách món ăn đó thành các nguyên liệu thô cần thiết để chuẩn bị.

#### Chi tiết Code Flow:
1. **Frontend:**
   - File: [MealSearchSection.tsx](file:///d:/project%20test/nutriwise-fe/components/food/MealSearchSection.tsx)
   - Nhập tên món ăn và các ghi chú đi kèm (ví dụ: "Ít béo, không hành lá").
   - Kích hoạt gọi API `POST /api/foods/meal/analyze` với body payload: `{ mealName, notes }`.

2. **Backend API Route Proxy (Next.js):**
   - File: [app/api/foods/meal/analyze/route.ts](file:///d:/project%20test/nutriwise-fe/app/api/foods/meal/analyze/route.ts)
   - Lưu ý quan trọng: Vì Axios nhận diện payload POST trong tùy chọn `data`, Proxy Route đảm bảo forward request body chính xác:
     ```typescript
     const body = await request.json();
     return callBackendWithAuth(request, `${API_ENDPOINTS.FOODS}/meal/analyze`, {
       method: 'POST',
       data: body // Dùng data thay vì body để Axios hoạt động ổn định
     });
     ```

3. **Backend Service Layer:**
   - File: [gemini.service.ts](file:///d:/project%20test/nutriwise-backend/src/food/gemini/gemini.service.ts)
   - Hàm `analyzeMealIngredients(mealName, notes)` kết hợp `MEAL_ANALYSIS_PROMPT` và gửi yêu cầu tới Gemini.
   - Nhận về cấu trúc JSON gồm:
     - `mealName`: Tên món ăn được chuẩn hóa.
     - `servings`: Số lượng khẩu phần chuẩn.
     - `cookingTime`: Thời gian nấu.
     - `difficulty`: Độ khó chế biến.
     - `ingredients`: Danh sách nguyên liệu thô cần chuẩn bị (tên nguyên liệu, định lượng, phân loại danh mục nhóm chất...).

4. **Fuzzy Match & Trả kết quả:**
   - Sau khi Gemini trả về kết quả, backend cũng chạy cơ chế `fuzzyMatchFoods` tự động để so khớp danh sách nguyên liệu với Database sẵn có. Trả kết quả hiển thị dạng Checklist trực quan lên FE thông qua component [MealAnalysisResult.tsx](file:///d:/project%20test/nutriwise-fe/components/food/MealAnalysisResult.tsx).

---

### Luồng 2.5: Quản lý tủ đồ cá nhân (Pantry CRUD Flow)

Giúp người dùng thêm nguyên liệu, cập nhật số lượng hoặc xóa nguyên liệu đã hết hạn khỏi tủ đồ cá nhân.

```mermaid
sequenceDiagram
    autonumber
    actor User as Người dùng
    participant FE as MyPantry.tsx (FE)
    participant Proxy as Next.js API Route
    participant BE as FoodController (BE)
    participant Service as FoodService (BE)
    participant DB as PostgreSQL DB

    %% Create Pantry Item
    Note over User, DB: LUỒNG THÊM THỰC PHẨM VÀO TỦ ĐỒ (PANTRY)
    User->>FE: Bấm nút "Thêm vào tủ đồ" từ Card thực phẩm
    FE->>Proxy: POST /api/foods/pantry { foodId, amount }
    Proxy->>BE: POST /foods/pantry { foodId, amount } (Bearer JWT)
    BE->>Service: createPantryFood(userId, dto)
    Service->>DB: Kiểm tra xem thực phẩm này đã có sẵn trong Pantry chưa?
    alt Đã tồn tại trong Pantry
        Service->>DB: Cộng dồn số lượng (amount = existing.amount + new.amount)
    else Chưa tồn tại
        Service->>DB: INSERT INTO pantry_food (userId, foodId, amount)
    end
    DB-->>Service: Trả về bản ghi PantryFood đã lưu
    Service-->>BE: Trả về PantryFood
    BE-->>Proxy: Status 201 Created
    Proxy-->>FE: Thông báo thêm thành công!
    FE->>User: Cập nhật giao diện Tủ đồ cá nhân tức thời
```

#### Chi tiết Code Flow:
1. **Thêm thực phẩm vào tủ đồ (Create):**
   - Từ màn hình tìm kiếm hoặc màn hình phân tích hình ảnh, bấm nút *"Thêm vào tủ đồ"*.
   - FE gọi API `POST /api/foods/pantry` gửi kèm `foodId` và `amount` (số lượng).
   - Backend `FoodService.createPantryFood(userId, dto)`:
     - Truy vấn xem món ăn có `foodId` đó đã có sẵn trong Pantry của user chưa.
     - Nếu đã có: Thực hiện **cộng dồn số lượng** (`amount += dto.amount`).
     - Nếu chưa có: Tạo bản ghi mới liên kết `userId` và `foodId`.
     - Lưu bản ghi bằng `pantryFoodRepo.save()`.

2. **Xem danh sách thực phẩm trong tủ đồ (Read):**
   - File: [MyPantry.tsx](file:///d:/project%20test/nutriwise-fe/components/food/MyPantry.tsx)
   - Khi chuyển sang tab "Tủ đồ cá nhân", Hook `useAxios` tự động gọi `GET /api/foods/pantry`.
   - Backend thực hiện câu truy vấn `LEFT JOIN` với bảng `Food` để lấy thông tin chi tiết tên món ăn, danh mục và calo của thực phẩm đang có trong tủ đồ.

3. **Cập nhật số lượng & Xóa (Update & Delete):**
   - Khi chỉnh sửa số lượng thực phẩm trong tủ đồ, FE gọi `PATCH /api/foods/pantry/:id` kèm theo số lượng mới.
   - Khi muốn vứt bỏ thực phẩm đã hết hạn, FE gọi `DELETE /api/foods/pantry/:id`. Backend thực hiện xóa trực tiếp bản ghi tương ứng khỏi bảng `pantry_food`.

---

### Luồng 2.6: Thiết lập sở thích & Cấm kỵ thực phẩm (Food Preferences CRUD)

Giúp người dùng đánh dấu các thực phẩm yêu thích để thuật toán AI ưu tiên đề xuất thực đơn, hoặc đánh dấu dị ứng/cấm kỵ để AI loại trừ hoàn toàn thực phẩm đó khỏi thực đơn đề xuất.

#### Chi tiết Code Flow:
1. **Đăng ký Sở thích (Create):**
   - File: [FoodPreferenceModal.tsx](file:///d:/project%20test/nutriwise-fe/components/food/FoodPreferenceModal.tsx)
   - Người dùng click chọn một món ăn, chọn trạng thái: `LIKE` (Yêu thích), `DISLIKE` (Không thích), hoặc `ALLERGY` (Dị ứng).
   - Kích hoạt API `POST /api/foods/preferences` với body: `{ foodId, type }`.
   - Backend kiểm tra nếu đã tồn tại bản ghi sở thích đối với món ăn này của người dùng đó: thực hiện cập nhật `type` mới, nếu chưa tồn tại thì tiến hành tạo mới bản ghi trong bảng `user_food_preference`.

2. **Liệt kê Sở thích (Read):**
   - Khi người dùng truy cập màn hình Cài đặt dinh dưỡng, hệ thống gọi API `GET /api/foods/preferences` để lấy danh sách toàn bộ các thực phẩm mà người dùng đã thiết lập sở thích để hiển thị trực quan theo các nhóm Tab tương ứng.

3. **Xóa Thiết lập (Delete):**
   - Bấm nút gỡ bỏ (ví dụ: gỡ món ăn ra khỏi danh sách dị ứng).
   - FE gọi API `DELETE /api/foods/preferences/:foodId`. Backend xóa bản ghi tương ứng để đưa thực phẩm đó về trạng thái thực phẩm bình thường trong thuật toán đề xuất.

---

## 🎯 Điểm nổi bật trong thiết kế Hệ thống

1. **Next.js Proxy API Gateway**: Next.js đóng vai trò bảo mật tuyệt đối cho token backend. Token JWT không bao giờ lộ dưới Client, mọi request được forward thông qua Proxy trung gian an toàn.
2. **Turbopack Compile & Cache**: Hệ thống tự động xóa cache `.next` và kiểm soát các tiến trình để tránh xung đột cổng phát triển, đảm bảo môi trường phát triển Next.js Turbopack chạy cực kỳ mượt mà.
3. **Resilient AI Mapping**: Gemini trả về JSON có thể biến động về kiểu dữ liệu (chuỗi số thay vì kiểu số thực), backend NestJS đóng vai trò chốt chặn cuối cùng thực hiện ép kiểu và chuẩn hóa tuyệt đối trước khi ghi vào Database PostgreSQL, ngăn chặn triệt để các lỗi `QueryFailedError` gây sập API.
