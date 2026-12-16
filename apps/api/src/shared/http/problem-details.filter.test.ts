import { ConflictException, HttpStatus } from '@nestjs/common';
import { z } from 'zod';
import { DomainProblem, ProblemDetailsFilter } from './problem-details.filter.js';

describe('ProblemDetailsFilter.toProblem', () => {
  const filter = new ProblemDetailsFilter();

  it(
    'maps Zod errors to 422 with field paths',
    {
      meta: {
        validates:
          'Cuando un dato enviado no es válido, la respuesta indica exactamente qué campo corregir.',
      },
    },
    () => {
      const result = z.object({ email: z.email() }).safeParse({ email: 'nope' });
      const problem = filter.toProblem(result.error);
      expect(problem.status).toBe(422);
      expect(problem.errors?.[0]?.path).toBe('email');
    },
  );

  it(
    'keeps the status, code and detail of domain problems',
    {
      meta: {
        validates:
          'Cuando se incumple una regla de negocio, la respuesta lleva un código propio que permite mostrar el mensaje correcto.',
      },
    },
    () => {
      const problem = filter.toProblem(
        new DomainProblem(HttpStatus.CONFLICT, 'out_of_stock', 'No stock left'),
      );
      expect(problem).toMatchObject({ status: 409, code: 'out_of_stock', detail: 'No stock left' });
    },
  );

  it(
    'keeps the status and message of Nest HTTP exceptions',
    {
      meta: {
        validates:
          'Los errores estándar del servidor conservan su tipo y su mensaje en la respuesta.',
      },
    },
    () => {
      const problem = filter.toProblem(new ConflictException('Already exists'));
      expect(problem).toMatchObject({ status: 409, detail: 'Already exists', title: 'Conflict' });
    },
  );

  it(
    'answers 500 without leaking the message of unexpected errors',
    {
      meta: {
        validates: 'Ante una falla inesperada, no se revelan detalles internos del sistema.',
      },
    },
    () => {
      const problem = filter.toProblem(new Error('secret stack detail'));
      expect(problem.status).toBe(500);
      expect(problem.detail).not.toContain('secret');
    },
  );
});
