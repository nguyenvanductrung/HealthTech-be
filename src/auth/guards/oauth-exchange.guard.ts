import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';

// Only the NextAuth server, after its provider callback, may exchange a verified identity.
@Injectable()
export class OAuthExchangeGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const secret = this.config.get<string>('AUTH_EXCHANGE_SECRET');
    const timestamp = req.headers['x-auth-timestamp'];
    const signature = req.headers['x-auth-signature'];
    if (!secret || secret.length < 32 || typeof timestamp !== 'string' || !/^\d+$/.test(timestamp) || Math.abs(Date.now() - Number(timestamp)) > 60000 || typeof signature !== 'string' || !/^[a-f0-9]{64}$/.test(signature)) throw new UnauthorizedException('Invalid OAuth exchange');
    const expected = createHmac('sha256', secret).update(timestamp + '.' + JSON.stringify(req.body)).digest();
    if (!timingSafeEqual(expected, Buffer.from(signature, 'hex'))) throw new UnauthorizedException('Invalid OAuth exchange');
    return true;
  }
}
