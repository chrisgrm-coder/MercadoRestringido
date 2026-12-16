import { describe, expect, it } from 'vitest';
import { cn } from './utils';

describe('cn', () => {
  it(
    'merges conflicting Tailwind classes',
    {
      meta: {
        validates:
          'Si dos estilos visuales se contradicen, gana el último, para que la pantalla se vea como se diseñó.',
      },
    },
    () => {
      expect(cn('px-2 py-1', 'px-4')).toBe('py-1 px-4');
    },
  );

  it(
    'leaves falsy class names out of the result',
    { meta: { validates: 'Los estilos condicionales que no aplican se ignoran.' } },
    () => {
      expect(cn('a', false, undefined, 'b')).toBe('a b');
    },
  );
});
