import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import type { Request } from 'express';
import type { Tx } from '../prisma/prisma.service';
import { ApiError } from './api-error';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface IdempotencyContext {
  key: string;
  method: string;
  path: string;
  requestHash: string;
}

/**
 * Every POST that creates money or a stay requires an `Idempotency-Key`
 * header with the client-generated UUID (FSD §3, §8).
 */
export const Idempotency = createParamDecorator((_: unknown, ctx: ExecutionContext): IdempotencyContext => {
  const req = ctx.switchToHttp().getRequest<Request>();
  const key = req.headers['idempotency-key'];
  if (typeof key !== 'string' || !UUID.test(key)) {
    throw new ApiError('IDEMPOTENCY_KEY_REQUIRED', 'Send an Idempotency-Key header with a UUID');
  }
  const requestHash = createHash('sha256').update(JSON.stringify(req.body ?? {})).digest('hex');
  return { key: key.toLowerCase(), method: req.method, path: req.route?.path ?? req.path, requestHash };
});

/**
 * Run `fn` at most once per (org, key), inside the caller's transaction.
 *
 * The key row is inserted first with ON CONFLICT DO NOTHING: a concurrent
 * request with the same key waits on that insert until the first transaction
 * commits, then finds the stored response and returns it instead of running
 * again. If `fn` throws, the transaction rolls back and the key is freed.
 */
export async function runIdempotent<T>(tx: Tx, orgId: string, idem: IdempotencyContext, fn: () => Promise<T>): Promise<T> {
  const inserted = await tx.$queryRaw<{ key: string }[]>`
    INSERT INTO idempotency_keys (org_id, key, method, path, request_hash, status_code, response_body)
    VALUES (${orgId}::uuid, ${idem.key}::uuid, ${idem.method}, ${idem.path}, ${idem.requestHash}, 0, '{}'::jsonb)
    ON CONFLICT (org_id, key) DO NOTHING
    RETURNING key`;

  if (inserted.length === 0) {
    const existing = await tx.idempotencyKey.findUniqueOrThrow({ where: { orgId_key: { orgId, key: idem.key } } });
    if (existing.requestHash !== idem.requestHash || existing.path !== idem.path) {
      throw new ApiError('IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was used for a different request');
    }
    return existing.responseBody as T;
  }

  const result = await fn();
  await tx.idempotencyKey.update({
    where: { orgId_key: { orgId, key: idem.key } },
    data: { statusCode: 201, responseBody: JSON.parse(JSON.stringify(result)) as Prisma.InputJsonValue },
  });
  return result;
}
