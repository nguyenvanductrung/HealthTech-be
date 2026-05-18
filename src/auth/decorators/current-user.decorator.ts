import { createParamDecorator, ExecutionContext } from '@nestjs/common';

/** Lấy user hiện tại từ JWT payload đã được xác thực */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    return request.user;
  },
);
