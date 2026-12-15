import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
  timestamp: string;
  statusCode: number;
  path: string;
  method: string;
}

@Injectable()
export class ResponseInterceptor<T> implements NestInterceptor<T, ApiResponse<T>> {
  intercept(context: ExecutionContext, next: CallHandler): Observable<ApiResponse<T>> {
    const ctx = context.switchToHttp();
    const response = ctx.getResponse();
    const request = ctx.getRequest();

    return next.handle().pipe(
      map((data: any) => {
        const custom = data && typeof data === 'object' && '__message' in data;
        return {
          success: true,
          message: custom ? data.__message : 'Request successful',
          data: custom ? data.data : data,
          timestamp: new Date().toISOString(),
          statusCode: response.statusCode,
          path: request.url,
          method: request.method,
        };
      }),
    );
  }
}

export function withMessage<T>(message: string, data: T) {
  return { __message: message, data };
}
