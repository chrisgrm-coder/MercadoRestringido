import { ConflictException, HttpStatus } from '@nestjs/common';
import { z } from 'zod';
import { DomainProblem, ProblemDetailsFilter } from './problem-details.filter.js';

describe('ProblemDetailsFilter.toProblem', () => {
  const filter = new ProblemDetailsFilter();

  it('maps Zod errors to 422 with field paths', () => {
    const result = z.object({ email: z.email() }).safeParse({ email: 'nope' });
    const problem = filter.toProblem(result.error);
    expect(problem.status).toBe(422);
    expect(problem.errors?.[0]?.path).toBe('email');
  });

  it('maps domain problems with their code', () => {
    const problem = filter.toProblem(
      new DomainProblem(HttpStatus.CONFLICT, 'out_of_stock', 'No stock left'),
    );
    expect(problem).toMatchObject({ status: 409, code: 'out_of_stock', detail: 'No stock left' });
  });

  it('maps Nest HTTP exceptions', () => {
    const problem = filter.toProblem(new ConflictException('Already exists'));
    expect(problem).toMatchObject({ status: 409, detail: 'Already exists', title: 'Conflict' });
  });

  it('hides unexpected errors', () => {
    const problem = filter.toProblem(new Error('secret stack detail'));
    expect(problem.status).toBe(500);
    expect(problem.detail).not.toContain('secret');
  });
});
