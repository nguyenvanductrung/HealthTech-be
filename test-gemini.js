const apiKey = 'AIzaSyD8RPegMq0RwrVvy8ot4bzphSy-z-ZPfas';
const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key=${apiKey}`;

const prompt = `Bạn là chuyên gia ẩm thực Việt Nam. Cho tên món ăn, hãy liệt kê đầy đủ nguyên liệu cần chuẩn bị. Trả về CHỈ JSON thuần, KHÔNG markdown:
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
}
Phân tích: Phở bò tái nạm
Ghi chú: Không hành lá, nhiều bánh phở`;

fetch(url, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: { temperature: 0.1, maxOutputTokens: 1500 }
  })
}).then(res => res.json()).then(data => {
  console.log(JSON.stringify(data, null, 2));
}).catch(console.error);
