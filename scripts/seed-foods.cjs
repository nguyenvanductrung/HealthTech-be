/*
 * Seed the small, explicitly-labelled starter catalog used by a new local
 * NutriWise installation. Values are serving estimates, not medical advice.
 * Existing foods are never overwritten.
 */
require('dotenv').config();

const { Client } = require('pg');

const referenceNote = 'Ước tính tham khảo cho khẩu phần phổ biến; thành phần và cách chế biến có thể làm thay đổi số liệu.';
const foods = [
  ['Phở bò', 'Beef pho', ['Grains', 'Meat'], 550, 31, 68, 18, 4, 5, 1250, 500, 'bát', ['pho', 'pho bo', 'phở bò', 'beef pho']],
  ['Phở gà', 'Chicken pho', ['Grains', 'Meat'], 430, 29, 58, 10, 3, 4, 1050, 450, 'bát', ['pho', 'pho ga', 'phở gà', 'chicken pho']],
  ['Bún bò Huế', 'Hue spicy beef noodle soup', ['Grains', 'Meat'], 610, 30, 70, 23, 3, 4, 1450, 500, 'bát', ['bun bo', 'bun bo hue', 'bún bò', 'bún bò huế']],
  ['Cơm trắng', 'Cooked white rice', ['Grains'], 260, 5, 57, 1, 1, 0, 5, 200, 'g', ['com', 'com trang', 'cơm', 'cơm trắng', 'rice']],
  ['Cơm tấm sườn', 'Broken rice with grilled pork chop', ['Grains', 'Meat'], 720, 32, 87, 27, 3, 8, 1100, 1, 'đĩa', ['com tam', 'com tam suon', 'cơm tấm', 'cơm tấm sườn']],
  ['Bánh mì thịt', 'Vietnamese pork sandwich', ['Grains', 'Meat'], 470, 21, 57, 17, 3, 6, 1050, 1, 'ổ', ['banh mi', 'banh mi thit', 'bánh mì', 'bánh mì thịt']],
  ['Cá hồi áp chảo', 'Pan-seared salmon', ['Fish'], 280, 25, 0, 19, 0, 0, 90, 150, 'g', ['ca hoi', 'cá hồi', 'salmon']],
  ['Cá thu kho', 'Braised mackerel', ['Fish'], 240, 24, 3, 14, 0, 2, 520, 120, 'g', ['ca thu', 'cá thu', 'mackerel']],
  ['Trứng gà luộc', 'Boiled chicken egg', ['Meat'], 78, 6.3, 0.6, 5.3, 0, 0.6, 62, 1, 'quả', ['trung', 'trung ga', 'trứng', 'trứng gà', 'egg']],
  ['Ức gà luộc', 'Boiled chicken breast', ['Meat'], 165, 31, 0, 3.6, 0, 0, 74, 100, 'g', ['uc ga', 'ức gà', 'chicken breast']],
  ['Rau cải luộc', 'Boiled leafy greens', ['Vegetables'], 25, 2.2, 4, 0.3, 2.2, 1, 45, 100, 'g', ['rau', 'rau cai', 'rau cải', 'vegetables']],
  ['Chuối', 'Banana', ['Fruits'], 105, 1.3, 27, 0.4, 3.1, 14, 1, 1, 'quả', ['chuoi', 'chuối', 'banana']],
  ['Sữa tươi không đường', 'Unsweetened fresh milk', ['Dairy'], 122, 6.4, 9.6, 6.4, 0, 9.6, 100, 240, 'ml', ['sua', 'sua tuoi', 'sữa', 'sữa tươi', 'milk']],
];

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  if (dryRun) {
    console.log(`Starter catalog is valid: ${foods.length} foods would be inserted if missing.`);
    return;
  }
  const client = new Client({
    host: process.env.DATABASE_HOST || 'localhost',
    port: Number(process.env.DATABASE_PORT || 5432),
    user: process.env.DATABASE_USERNAME || 'postgres',
    password: process.env.DATABASE_PASSWORD || 'password',
    database: process.env.DATABASE_NAME || 'nutriwise',
  });
  await client.connect();
  let inserted = 0;
  try {
    for (const [name, nameEn, categories, calories, protein, carbs, fat, fiber, sugar, sodium, servingSize, servingUnit, keywords] of foods) {
      const result = await client.query(
        `INSERT INTO foods (
          name, "nameEn", categories, "servingSizes", "servingSize", "servingUnit",
          calories, protein, carbs, fat, fiber, sugar, sodium, keywords, description, "isVerified", "isDeleted", "createdAt", "updatedAt"
        )
        SELECT $1::varchar, $2::varchar, $3::text[], $4::jsonb, $5::float, $6::varchar, $7::float, $8::float, $9::float, $10::float, $11::float, $12::float, $13::float, $14::text[], $15::text, false, false, NOW(), NOW()
        WHERE NOT EXISTS (SELECT 1 FROM foods WHERE name = $1::varchar)`,
        [
          name, nameEn, categories, JSON.stringify([{ size: servingSize, unit: servingUnit, description: 'Khẩu phần tham khảo' }]),
          servingSize, servingUnit, calories, protein, carbs, fat, fiber, sugar, sodium, keywords,
          referenceNote,
        ],
      );
      inserted += result.rowCount || 0;
    }
  } finally {
    await client.end();
  }
  console.log(`Starter catalog ready: inserted ${inserted}, already present ${foods.length - inserted}.`);
}

main().catch((error) => {
  console.error(`Could not seed starter foods: ${error.message}`);
  process.exitCode = 1;
});
