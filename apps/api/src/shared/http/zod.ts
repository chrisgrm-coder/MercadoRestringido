import { applyDecorators, type PipeTransform } from '@nestjs/common';
import { ApiBody, ApiQuery } from '@nestjs/swagger';
import { z } from 'zod';

/**
 * Validates (and coerces) a request part with a Zod schema from @mr/contracts.
 * Errors bubble up as ZodError and become a 422 Problem Details response.
 *
 *   @Post() create(@Body(new ZodPipe(CreateThingSchema)) input: CreateThingInput) {}
 */
export class ZodPipe<T extends z.ZodType> implements PipeTransform<unknown, z.infer<T>> {
  constructor(private readonly schema: T) {}

  transform(value: unknown): z.infer<T> {
    return this.schema.parse(value);
  }
}

/** Converts a Zod schema to the JSON Schema shape Swagger expects. */
export function toOpenApiSchema(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _ignored, ...jsonSchema } = z.toJSONSchema(schema, {
    io: 'input',
    unrepresentable: 'any',
  });
  return jsonSchema;
}

/** Documents a Zod-validated request body in OpenAPI (keeps Zod as the single source). */
export function ApiZodBody(schema: z.ZodType, description?: string) {
  return applyDecorators(ApiBody({ schema: toOpenApiSchema(schema), description }));
}

/** Documents Zod-validated query parameters in OpenAPI. */
export function ApiZodQuery(schema: z.ZodObject) {
  const json = toOpenApiSchema(schema) as {
    properties?: Record<string, Record<string, unknown>>;
    required?: string[];
  };
  const decorators = Object.entries(json.properties ?? {}).map(([name, property]) =>
    ApiQuery({ name, required: json.required?.includes(name) ?? false, schema: property }),
  );
  return applyDecorators(...decorators);
}
