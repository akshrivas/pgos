import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { ApiErrorBody } from '@pgos/shared';
import type { Response } from 'express';
import { ZodError } from 'zod';

/** Every error leaves the API as { code, message, details } (FSD §8). */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger('ErrorFilter');

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    const [status, body] = this.toBody(exception);
    if (status >= 500) this.logger.error(exception instanceof Error ? exception.stack : String(exception));
    res.status(status).json(body);
  }

  private toBody(exception: unknown): [number, ApiErrorBody] {
    if (exception instanceof ZodError) {
      return [
        HttpStatus.BAD_REQUEST,
        {
          code: 'VALIDATION_FAILED',
          message: 'Request validation failed',
          details: exception.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        },
      ];
    }
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const response = exception.getResponse();
      if (typeof response === 'object' && response !== null && 'code' in response) {
        return [status, response as ApiErrorBody];
      }
      const code = status === 404 ? 'NOT_FOUND' : status === 401 ? 'UNAUTHENTICATED' : status === 403 ? 'FORBIDDEN_ROLE' : status < 500 ? 'VALIDATION_FAILED' : 'INTERNAL';
      return [status, { code, message: exception.message }];
    }
    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        return [HttpStatus.CONFLICT, { code: 'DUPLICATE_REQUEST', message: 'Duplicate record', details: exception.meta }];
      }
      if (exception.code === 'P2025') {
        return [HttpStatus.NOT_FOUND, { code: 'NOT_FOUND', message: 'Record not found' }];
      }
    }
    // body-parser errors (photo uploads too large, broken JSON) carry their own 4xx status.
    const bp = exception as { type?: unknown; status?: unknown } | null;
    if (bp && typeof bp.type === 'string' && typeof bp.status === 'number' && bp.status >= 400 && bp.status < 500) {
      if (bp.type === 'entity.too.large') return [HttpStatus.PAYLOAD_TOO_LARGE, { code: 'UPLOAD_INVALID', message: 'Request body is too large' }];
      return [bp.status, { code: 'VALIDATION_FAILED', message: 'Request body could not be read' }];
    }
    return [HttpStatus.INTERNAL_SERVER_ERROR, { code: 'INTERNAL', message: 'Something went wrong' }];
  }
}
