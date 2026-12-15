import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { QueryFailedError } from 'typeorm';

const PG_ERRORS: Record<string, { status: number; message: string }> = {
  '23505': { status: HttpStatus.CONFLICT, message: 'A record with the same unique value already exists' },
  '23503': { status: HttpStatus.CONFLICT, message: 'The record is still referenced by other records' },
  '23514': { status: HttpStatus.BAD_REQUEST, message: 'A value breaks a database rule' },
  '22P02': { status: HttpStatus.BAD_REQUEST, message: 'A value has the wrong format' },
};

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] = 'Internal server error';
    let detail: string | undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      message = typeof body === 'string' ? body : ((body as any).message ?? exception.message);
    } else if (exception instanceof QueryFailedError && PG_ERRORS[(exception as any).code]) {
      const known = PG_ERRORS[(exception as any).code];
      status = known.status;
      message = known.message;
      detail = (exception as any).detail;
    } else {
      this.logger.error(
        `Unexpected error on ${request.method} ${request.url}: ${(exception as Error)?.message}`,
        (exception as Error)?.stack,
      );
    }

    if (status >= 500 && exception instanceof HttpException) {
      this.logger.error(`HTTP ${status} on ${request.method} ${request.url}: ${JSON.stringify(message)}`);
    }

    response.status(status).json({
      success: false,
      statusCode: status,
      message,
      ...(detail ? { detail } : {}),
      timestamp: new Date().toISOString(),
      path: request.url,
      method: request.method,
    });
  }
}
