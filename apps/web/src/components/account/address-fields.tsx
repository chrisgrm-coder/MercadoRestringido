import { COLOMBIA_DEPARTMENTS } from '@mr/contracts';
import { Field, type FieldErrors, SelectField } from '@/components/ui/form-field';
import { getDictionary } from '@/i18n';

const t = getDictionary().addressForm;

/** The fields of a Colombian address. Used by checkout and the address book. */
export function AddressFields({
  errors,
  value,
  withLabel = false,
}: {
  errors: FieldErrors;
  value: (name: string) => string | undefined;
  /** Show the optional "Casa / Oficina" name (the address book does, checkout does not). */
  withLabel?: boolean;
}) {
  const f = t.fields;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {withLabel && (
        <div className="sm:col-span-2">
          <Field
            name="label"
            defaultValue={value('label')}
            label={f.label}
            errors={errors}
            placeholder={t.placeholders.label}
          />
        </div>
      )}
      <Field
        name="contactName"
        defaultValue={value('contactName')}
        label={f.contactName}
        autoComplete="name"
        errors={errors}
      />
      <Field
        name="contactPhone"
        defaultValue={value('contactPhone')}
        label={f.contactPhone}
        autoComplete="tel"
        errors={errors}
        type="tel"
        placeholder={t.placeholders.contactPhone}
      />
      <Field
        name="streetName"
        defaultValue={value('streetName')}
        label={f.streetName}
        autoComplete="address-line1"
        errors={errors}
        placeholder={t.placeholders.streetName}
      />
      <div className="grid grid-cols-2 gap-4">
        <Field
          name="streetNumber"
          defaultValue={value('streetNumber')}
          label={f.streetNumber}
          errors={errors}
          placeholder={t.placeholders.streetNumber}
        />
        <Field
          name="apartment"
          defaultValue={value('apartment')}
          label={f.apartment}
          autoComplete="address-line2"
          errors={errors}
        />
      </div>
      <Field
        name="references"
        defaultValue={value('references')}
        label={f.references}
        errors={errors}
      />
      <Field
        name="city"
        defaultValue={value('city')}
        label={f.city}
        autoComplete="address-level2"
        errors={errors}
      />
      <SelectField
        name="state"
        defaultValue={value('state')}
        label={f.state}
        options={COLOMBIA_DEPARTMENTS}
        placeholder={t.placeholders.state}
        errors={errors}
      />
      <Field
        name="zipCode"
        defaultValue={value('zipCode')}
        label={f.zipCode}
        autoComplete="postal-code"
        errors={errors}
      />
    </div>
  );
}
