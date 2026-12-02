import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { ProblemDetails } from '@mr/contracts';
import { Prisma } from '@mr/db';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { ZodError } from 'zod';

const PROBLEM_BASE = 'https://mercado-restringido.local/problems';

/** Raise this from use cases for business-rule violations with a stable machine code. */
export class DomainProblem extends HttpException {
  constructor(
    status: HttpStatus,
    readonly code: string,
    detail: string,
  ) {
    super(detail, status);
  }
}

/**
 * Converts every error into an RFC 9457 `application/problem+json` response.
 * Unexpected errors are logged with the request id and returned as a generic 500, so
 * internals never leak to clients.
 */
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemDetailsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<FastifyRequest>();
    const reply = http.getResponse<FastifyReply>();
    const problem = this.toProblem(exception);
    problem.instance = request.url;
    problem.requestId = String(request.id);

    if (problem.status >= 500) {
      this.logger.error({ err: exception, requestId: request.id }, 'Unhandled error');
    }
    void reply
      .status(problem.status)
      .header('content-type', 'application/problem+json')
      .send(problem);
  }

  toProblem(exception: unknown): ProblemDetails {
    if (exception instanceof ZodError) {
      return {
        type: `${PROBLEM_BASE}/validation`,
        title: 'Validation failed',
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        code: 'validation_failed',
        errors: exception.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      };
    }

    if (exception instanceof DomainProblem) {
      return {
        type: `${PROBLEM_BASE}/${exception.code}`,
        title: HttpStatus[exception.getStatus()] ?? 'Error',
        status: exception.getStatus(),
        code: exception.code,
        detail: exception.message,
      };
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const response = exception.getResponse();
      const detail =
        typeof response === 'string'
          ? response
          : typeof response === 'object' && response !== null && 'message' in response
            ? String((response as { message: unknown }).message)
            : exception.message;
      return {
        type: `${PROBLEM_BASE}/http-${status}`,
        title: exception.name.replace(/Exception$/, '').replace(/([a-z])([A-Z])/g, '$1 $2'),
        status,
        detail,
      };
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        return {
          type: `${PROBLEM_BASE}/conflict`,
          title: 'Conflict',
          status: HttpStatus.CONFLICT,
          code: 'unique_violation',
          detail: 'A resource with the same unique value already exists.',
        };
      }
      if (exception.code === 'P2025') {
        return {
          type: `${PROBLEM_BASE}/not-found`,
          title: 'Not Found',
          status: HttpStatus.NOT_FOUND,
          code: 'not_found',
        };
      }
    }

    return {
      type: `${PROBLEM_BASE}/internal`,
      title: 'Internal Server Error',
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      detail: 'An unexpected error occurred. Use the requestId to find it in the logs.',
    };
  }
}
