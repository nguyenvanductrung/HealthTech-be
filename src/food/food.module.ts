import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';
import { HttpModule } from '@nestjs/axios';

import { FoodController } from './food.controller';
import { FoodService } from './food.service';
import { GeminiService } from './gemini/gemini.service';

import { Food } from './entities/food.entity';
import { UserFoodPreference } from './entities/user-food-preference.entity';
import { PantryFood } from './entities/pantry-food.entity';
import { FoodImageAnalysisEntity } from './entities/food-image-analysis.entity';

@Module({
  imports: [
    ConfigModule,
    TypeOrmModule.forFeature([
      Food,
      UserFoodPreference,
      PantryFood,
      FoodImageAnalysisEntity,
    ]),
    HttpModule,
    MulterModule.register({
      limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
      fileFilter: (req, file, cb) => {
        const allowed = ['image/jpeg', 'image/png', 'image/webp'];
        cb(null, allowed.includes(file.mimetype));
      },
    }),
  ],
  controllers: [FoodController],
  providers: [FoodService, GeminiService],
  exports: [FoodService, GeminiService],
})
export class FoodModule {}
