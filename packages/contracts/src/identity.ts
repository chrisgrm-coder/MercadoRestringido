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

const PHONE_PATTERN = /^\+?[\d\s()-]{6,20}$/;

/** Public nickname: uppercase letters, digits and underscores (lowercase input is upper-cased). */
export const NicknameSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9_]{3,20}$/, 'Use 3 to 20 letters, digits or underscores');

/** The signed-in user's own profile (GET /api/v1/me/profile). Never shown to other users. */
export const ProfileSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  emailVerified: z.boolean(),
  nickname: z.string().nullable(),
  phone: z.string().nullable(),
  isSeller: z.boolean(),
  /** ISO date-time, null until seller mode is turned on. */
  sellerSince: z.string().nullable(),
});
export type ProfileDto = z.infer<typeof ProfileSchema>;

/** PATCH /api/v1/me/profile: only the fields sent change; `phone: null` removes it. */
export const UpdateProfileSchema = z
  .object({
    name: z.string().trim().min(2, 'Enter your full name').max(80).optional(),
    nickname: NicknameSchema.optional(),
    phone: z
      .string()
      .trim()
      .regex(PHONE_PATTERN, 'Enter a valid phone number')
      .nullable()
      .optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    message: 'Send at least one field to change',
  });
export type UpdateProfileInput = z.infer<typeof UpdateProfileSchema>;

/** POST /api/v1/me/seller: turning seller mode on needs the seller terms accepted. */
export const BecomeSellerSchema = z.object({ acceptTerms: z.literal(true) });
export type BecomeSellerInput = z.infer<typeof BecomeSellerSchema>;

export const AddressInputSchema = z.object({
  label: z.string().trim().max(40).optional(),
  contactName: z.string().trim().min(2, 'Who receives the package?').max(80),
  contactPhone: z.string().trim().regex(PHONE_PATTERN, 'Enter a valid phone number'),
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

/** The 32 departments of Colombia plus its capital district: the options of the address form. */
export const COLOMBIA_DEPARTMENTS = [
  'Amazonas',
  'Antioquia',
  'Arauca',
  'Atlántico',
  'Bogotá D.C.',
  'Bolívar',
  'Boyacá',
  'Caldas',
  'Caquetá',
  'Casanare',
  'Cauca',
  'Cesar',
  'Chocó',
  'Córdoba',
  'Cundinamarca',
  'Guainía',
  'Guaviare',
  'Huila',
  'La Guajira',
  'Magdalena',
  'Meta',
  'Nariño',
  'Norte de Santander',
  'Putumayo',
  'Quindío',
  'Risaralda',
  'San Andrés y Providencia',
  'Santander',
  'Sucre',
  'Tolima',
  'Valle del Cauca',
  'Vaupés',
  'Vichada',
] as const;
export type ColombiaDepartment = (typeof COLOMBIA_DEPARTMENTS)[number];
