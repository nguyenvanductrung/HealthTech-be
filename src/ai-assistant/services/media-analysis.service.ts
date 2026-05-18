import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleGenerativeAI } from '@google/generative-ai';
import * as fs from 'fs';

// Helper function to safely serialize objects with circular references
function safeStringify(obj: any, space?: number): string {
  const seen = new WeakSet();
  return JSON.stringify(obj, (key, value) => {
    if (typeof value === 'object' && value !== null) {
      if (seen.has(value)) {
        return '[Circular Reference]';
      }
      seen.add(value);
    }
    return value;
  }, space);
}
import { MediaType } from '../dto/ai-action.dto';

@Injectable()
export class MediaAnalysisService {
  private readonly logger = new Logger(MediaAnalysisService.name);
  private genAI: GoogleGenerativeAI;
  private model: any;
  private visionModel: any;

  constructor(private configService: ConfigService) {
    const apiKey = this.configService.get<string>('GEMINI_API_KEY') || '';
    if (apiKey) {
      this.genAI = new GoogleGenerativeAI(apiKey);
      // Gemini 1.5 Flash is great for audio and general tasks
      this.model = this.genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
      // Gemini 1.5 Pro is better for complex vision tasks if needed, but Flash is usually enough
      this.visionModel = this.genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
      this.logger.log('Gemini initialized for Media Analysis Service');
    }
  }

  async analyzeVoice(audioUrl: string): Promise<{
    transcription: string;
    confidence: number;
    detectedIntent?: string;
  }> {
    try {
      this.logger.log(`Analyzing voice from: ${audioUrl}`);

      // Sử dụng OpenAI Whisper để chuyển đổi speech-to-text
      const transcription = await this.transcribeAudio(audioUrl);
      
      // Phân tích ý định từ transcription
      const intentAnalysis = await this.analyzeVoiceIntent(transcription);

      return {
        transcription,
        confidence: intentAnalysis.confidence,
        detectedIntent: intentAnalysis.intent
      };
    } catch (error) {
      this.logger.error('Error analyzing voice:', error);
      throw error;
    }
  }

  async analyzeImage(imageUrl: string): Promise<{
    detectedFoods: string[];
    estimatedCalories: number;
    confidence: number;
    imageDescription: string;
    suggestions: string[];
  }> {
    try {
      this.logger.log(`Analyzing image from: ${imageUrl}`);

      // Sử dụng OpenAI Vision để phân tích ảnh
      const imageAnalysis = await this.analyzeImageWithVision(imageUrl);
      
      // Phân tích thực phẩm và tính calo
      const foodAnalysis = await this.analyzeFoodFromImage(imageAnalysis.description);
      
      // Đề xuất actions dựa trên phân tích
      const suggestions = this.suggestActionsFromFoodAnalysis(foodAnalysis);

      return {
        detectedFoods: foodAnalysis.foods,
        estimatedCalories: foodAnalysis.calories,
        confidence: foodAnalysis.confidence,
        imageDescription: imageAnalysis.description,
        suggestions
      };
    } catch (error) {
      this.logger.error('Error analyzing image:', error);
      throw error;
    }
  }

  private async transcribeAudio(audioUrl: string): Promise<string> {
    try {
      if (!this.model) throw new Error('Gemini not initialized');

      // Note: If audioUrl is a path to a file, we read it
      // If it's a URL, we might need to download it first or use fetch
      // Assuming it's a local path or we can fetch it
      let audioBuffer: Buffer;
      let mimeType = 'audio/mpeg'; // Default

      if (audioUrl.startsWith('http')) {
        const response = await fetch(audioUrl);
        audioBuffer = Buffer.from(await response.arrayBuffer());
        mimeType = response.headers.get('content-type') || 'audio/mpeg';
      } else {
        audioBuffer = fs.readFileSync(audioUrl);
        // Detect mime type from extension
        if (audioUrl.endsWith('.wav')) mimeType = 'audio/wav';
        else if (audioUrl.endsWith('.ogg')) mimeType = 'audio/ogg';
        else if (audioUrl.endsWith('.webm')) mimeType = 'audio/webm';
      }

      const result = await this.model.generateContent([
        {
          inlineData: {
            data: audioBuffer.toString('base64'),
            mimeType: mimeType
          }
        },
        { text: 'Hãy chuyển văn bản từ đoạn âm thanh này sang tiếng Việt. Chỉ trả về nội dung văn bản.' }
      ]);

      return result.response.text() || '';
    } catch (error) {
      this.logger.error('Error transcribing audio with Gemini:', error);
      throw error;
    }
  }

  private async analyzeVoiceIntent(transcription: string): Promise<{
    intent: string;
    confidence: number;
  }> {
    try {
      if (!this.model) throw new Error('Gemini not initialized');

      const prompt = `Phân tích ý định từ: "${transcription}". Trả về JSON với intent và confidence.`;
      const systemInstruction = 'Bạn là AI chuyên phân tích ý định từ giọng nói tiếng Việt cho hệ thống quản lý dinh dưỡng.';
      
      const result = await this.model.generateContent([
        { text: systemInstruction },
        { text: prompt }
      ]);

      const content = result.response.text();
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        return JSON.parse(jsonMatch[0]);
      }

      return { intent: 'unknown', confidence: 0.5 };
    } catch (error) {
      this.logger.error('Error analyzing voice intent with Gemini:', error);
      return { intent: 'unknown', confidence: 0.3 };
    }
  }

  private async analyzeImageWithVision(imageUrl: string): Promise<{
    description: string;
    confidence: number;
  }> {
    try {
      if (!this.visionModel) throw new Error('Gemini Vision not initialized');

      let imageData: string;
      let mimeType = 'image/jpeg';

      if (imageUrl.startsWith('http')) {
        const response = await fetch(imageUrl);
        const buffer = Buffer.from(await response.arrayBuffer());
        imageData = buffer.toString('base64');
        mimeType = response.headers.get('content-type') || 'image/jpeg';
      } else {
        const buffer = fs.readFileSync(imageUrl);
        imageData = buffer.toString('base64');
        if (imageUrl.endsWith('.png')) mimeType = 'image/png';
        else if (imageUrl.endsWith('.webp')) mimeType = 'image/webp';
      }

      const result = await this.visionModel.generateContent([
        {
          inlineData: {
            data: imageData,
            mimeType: mimeType
          }
        },
        { text: 'Mô tả chi tiết những gì bạn thấy trong ảnh này. Nếu có thực phẩm, hãy liệt kê tên và ước tính lượng calo. Trả lời bằng tiếng Việt.' }
      ]);

      return {
        description: result.response.text() || '',
        confidence: 0.8
      };
    } catch (error) {
      this.logger.error('Error analyzing image with Gemini Vision:', error);
      throw error;
    }
  }

  private async analyzeFoodFromImage(description: string): Promise<{
    foods: string[];
    calories: number;
    confidence: number;
  }> {
    try {
      if (!this.model) throw new Error('Gemini not initialized');

      const prompt = `Phân tích thực phẩm từ mô tả: "${description}". Trả về JSON với foods (array), calories (number), confidence (0-1).`;
      const systemInstruction = 'Bạn là chuyên gia dinh dưỡng. Phân tích thực phẩm và ước tính calo. Trả về JSON chính xác.';
      
      const result = await this.model.generateContent([
        { text: systemInstruction },
        { text: prompt }
      ]);

      const content = result.response.text();
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        return JSON.parse(jsonMatch[0]);
      }

      return { foods: [], calories: 0, confidence: 0.3 };
    } catch (error) {
      this.logger.error('Error analyzing food from image with Gemini:', error);
      return { foods: [], calories: 0, confidence: 0.3 };
    }
  }

  private suggestActionsFromFoodAnalysis(foodAnalysis: {
    foods: string[];
    calories: number;
    confidence: number;
  }): string[] {
    const suggestions: string[] = [];

    if (foodAnalysis.foods.length > 0) {
      suggestions.push('ADD_MEAL');
      suggestions.push('SEARCH_FOOD');
      
      if (foodAnalysis.calories > 0) {
        suggestions.push('GET_NUTRITION_ADVICE');
      }
    }

    return suggestions;
  }
}
