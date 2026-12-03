import { z } from 'zod';

/** Sign-up form (the web app validates it; Better Auth receives name/email/password). */
export const SignUpSchema = z.object({
  name: z.string().trim().min(2, 'Enter your full name').max(80),
  email: z.email('Enter a valid email address'),
  password: z.string().min(8, 'Use at least 8 characters').max(128),
});
export type SignUpInput = z.infer<typeof SignUpSchema>;

export const SignInSchema = z.object({
  email: z.email('Enter a valid email address'),
  password: z.string().min(1, 'Enter your password'),
});
export type SignInInput = z.infer<typeof SignInSchema>;

export const UserStatusSchema = z.enum(['pending_verification', 'active', 'suspended', 'banned']);
export type UserStatus = z.infer<typeof UserStatusSchema>;

/** The signed-in user, as returned by GET /api/v1/me. */
export const MeSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  emailVerified: z.boolean(),
  nickname: z.string().nullable(),
  status: UserStatusSchema,
  roles: z.array(z.enum(['buyer', 'seller', 'admin', 'moderator'])),
});
export type MeDto = z.infer<typeof MeSchema>;

export const AddressInputSchema = z.object({
  label: z.string().trim().max(40).optional(),
  contactName: z.string().trim().min(2, 'Who receives the package?').max(80),
  contactPhone: z
    .string()
    .trim()
    .regex(/^\+?[\d\s()-]{6,20}$/, 'Enter a valid phone number'),
  streetName: z.string().trim().min(2, 'Enter the street').max(80),
  streetNumber: z.string().trim().min(1, 'Enter the number').max(10),
  apartment: z.string().trim().max(20).optional(),
  /** Optional: most Colombian buyers do not use postal codes. */
  zipCode: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9 -]{3,10}$/, 'Enter a valid postal code')
    .optional(),
  city: z.string().trim().min(2, 'Enter the city').max(60),
  /** Department (CO), state or province. */
  state: z.string().trim().min(2, 'Enter the department, state or province').max(60),
  references: z.string().trim().max(120).optional(),
});
export type AddressInput = z.infer<typeof AddressInputSchema>;

export const AddressSchema = AddressInputSchema.extend({
  id: z.string(),
  country: z.string(),
  isDefaultShipping: z.boolean(),
});
export type AddressDto = z.infer<typeof AddressSchema>;

export const AddressListSchema = z.object({ items: z.array(AddressSchema) });
export type AddressListDto = z.infer<typeof AddressListSchema>;
