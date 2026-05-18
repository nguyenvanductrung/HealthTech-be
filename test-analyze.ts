import { NestFactory } from '@nestjs/core';
import { AppModule } from './src/app.module';
import { FoodController } from './src/food/food.controller';

async function test() {
  console.log('Khởi tạo NestJS Application Context...');
  const app = await NestFactory.createApplicationContext(AppModule);
  
  const foodController = app.get(FoodController);
  
  console.log('\n=============================================');
  console.log('🚀 TESTING ENDPOINT: /foods/meal/analyze');
  console.log('=============================================');
  
  const dto = { 
    mealName: 'Phở bò tái nạm', 
    notes: 'Không hành lá, nhiều bánh phở' 
  };
  console.log('📥 Input:', dto);
  console.log('⏳ Đang gửi yêu cầu tới AI (Gemini)... (vui lòng đợi vài giây)\n');

  try {
    const result = await foodController.analyzeMeal(
      { id: 1, userId: 1 }, // Mock user info
      dto
    );
    console.log('✅ KẾT QUẢ TỪ AI:');
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error('❌ LỖI:', error.message || error);
  }

  await app.close();
}

test();
