import { NestFactory } from '@nestjs/core';
import { AppModule } from './src/app.module';
import { FoodController } from './src/food/food.controller';

async function bootstrap() {
  console.log('🔄 Khởi tạo ứng dụng NestJS context...');
  const app = await NestFactory.createApplicationContext(AppModule);
  console.log('✅ Đã khởi tạo thành công context.');

  const foodController = app.get(FoodController);
  console.log('🔍 Đang gọi FoodController.search với forceAI=true...');

  try {
    const result = await foodController.search({
      query: 'gà',
      page: 1,
      limit: 12,
    });
    console.log('🎉 Thành công! Kết quả trả về:');
    console.log(JSON.stringify(result, null, 2));
  } catch (error: any) {
    console.error('❌ Thất bại! Lỗi xảy ra:');
    if (error.stack) {
      console.error(error.stack);
    } else {
      console.error(error);
    }
  } finally {
    await app.close();
  }
}

bootstrap();
