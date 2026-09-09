import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { AiAssistantController } from './ai-assistant.controller';
import { CoreAssistantService } from './core-assistant.service';
import { AssistantModelService } from './services/assistant-model.service';
import { AssistantRequest } from './entities/assistant-request.entity';
import { MealModule } from '../meal/meal.module';
import { WaterModule } from '../water/water.module';
import { AISemanticService } from './services/ai-semantic.service';
import { MediaAnalysisService } from './services/media-analysis.service';
import { MediaDetectionService } from './services/media-detection.service';
import { ChatMessage } from './entities/chat-message.entity';
import { UserPlatform } from './entities/user-platform.entity';
import { User } from '../user/entities/user.entity';
import { ProfileModule } from '../profile/profile.module';
import { SettingsModule } from '../settings/settings.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([ChatMessage, UserPlatform, User, AssistantRequest]),
    ConfigModule, MealModule, WaterModule,
    ProfileModule,
    SettingsModule,
  ],
  controllers: [AiAssistantController],
  providers: [CoreAssistantService, AssistantModelService],
  exports: [CoreAssistantService],
})
export class AiAssistantModule {}
