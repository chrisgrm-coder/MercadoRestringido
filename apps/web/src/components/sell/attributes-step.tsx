'use client';

import type { CategoryAttributeDto } from '@mr/contracts';
import { X } from 'lucide-react';
import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, type FieldErrors } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { fill, getDictionary } from '@/i18n';
import { addValue, comboKey } from '@/lib/listing-form';
import {
  draftCombinations,
  specAttributes,
  totalStock,
  validateAttributes,
  variationAttributes,
} from './draft';
import type { StepProps } from './listing-wizard';
import { StepActions } from './step-actions';

const t = getDictionary().sellForm;
const a = t.attributes;

const MESSAGES: Record<string, string> = {
  required: a.requiredError,
  number: a.numberError,
  noCombinations: a.noCombinations,
  tooMany: a.tooMany,
  stock: a.stockError,
};

function messages(found: Record<string, string>): FieldErrors {
  return Object.fromEntries(Object.entries(found).map(([key, code]) => [key, MESSAGES[code]!]));
}

export function AttributesStep({ draft, update, onNext, onBack }: StepProps) {
  // After the first "Continuar", errors follow the draft: fixing a field clears its message.
  const [checked, setChecked] = useState(false);
  const errors: FieldErrors = checked ? messages(validateAttributes(draft)) : {};
  const specs = specAttributes(draft);
  const variationAttrs = variationAttributes(draft);
  const combos = draftCombinations(draft);

  function next() {
    setChecked(true);
    if (Object.keys(validateAttributes(draft)).length === 0) onNext();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle id="wizard-step-title">{a.title}</CardTitle>
        <p className="text-sm text-muted-foreground">
          {draft.category?.path.map((node) => node.name).join(' › ')}
        </p>
      </CardHeader>
      <CardContent className="space-y-6">
        <p className="text-sm text-muted-foreground">{a.intro}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          {specs.map((attribute) => (
            <div key={attribute.id}>
              <Field
                name={`spec-${attribute.id}`}
                label={
                  attribute.required ? fill(a.required, { name: attribute.name }) : attribute.name
                }
                value={draft.specs[attribute.id] ?? ''}
                onChange={(event) =>
                  update({ specs: { ...draft.specs, [attribute.id]: event.target.value } })
                }
                list={attribute.suggestedValues.length ? `suggest-${attribute.id}` : undefined}
                autoComplete="off"
                maxLength={80}
                hint={attribute.unit ? fill(a.unit, { unit: attribute.unit }) : undefined}
                errors={
                  errors[attribute.id] ? { [`spec-${attribute.id}`]: errors[attribute.id]! } : {}
                }
              />
              <Suggestions attribute={attribute} />
            </div>
          ))}
        </div>

        {variationAttrs.length > 0 && (
          <fieldset className="space-y-4 rounded-lg border p-4">
            <legend className="px-1 font-medium">{a.variationsTitle}</legend>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={draft.hasVariations}
                onChange={(event) => update({ hasVariations: event.target.checked })}
                data-testid="sell-has-variations"
              />
              {a.variationsToggle}
            </label>
            {draft.hasVariations && (
              <>
                <p className="text-sm text-muted-foreground">{a.variationsHint}</p>
                {variationAttrs.map((attribute) => (
                  <ValueChips
                    key={attribute.id}
                    attribute={attribute}
                    values={draft.dimensions[attribute.id] ?? []}
                    onChange={(values) =>
                      update({ dimensions: { ...draft.dimensions, [attribute.id]: values } })
                    }
                  />
                ))}
                {errors.variations && <Alert variant="error">{errors.variations}</Alert>}
                {combos.length > 0 && (
                  <table className="w-full text-sm" data-testid="sell-combinations">
                    <caption className="pb-2 text-left font-medium">
                      {fill(a.combinations, { count: combos.length })}
                    </caption>
                    <thead>
                      <tr className="border-b text-left text-muted-foreground">
                        <th className="py-1 font-normal">{a.combination}</th>
                        <th className="w-28 py-1 font-normal">{a.stock}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {combos.map((combination) => {
                        const key = comboKey(combination);
                        const label = combination.map((part) => part.value).join(' · ');
                        return (
                          <tr key={key} className="border-b last:border-0">
                            <td className="py-1.5">{label}</td>
                            <td className="py-1.5">
                              <Input
                                aria-label={`${a.stock}: ${label}`}
                                inputMode="numeric"
                                value={draft.variationStock[key] ?? ''}
                                placeholder="0"
                                onChange={(event) =>
                                  update({
                                    variationStock: {
                                      ...draft.variationStock,
                                      [key]: event.target.value,
                                    },
                                  })
                                }
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
                {combos.length > 0 && (
                  <p className="text-sm text-muted-foreground">
                    {fill(t.details.stockFromVariations, { count: totalStock(draft) })}
                  </p>
                )}
              </>
            )}
          </fieldset>
        )}
        <StepActions onBack={onBack} onNext={next} />
      </CardContent>
    </Card>
  );
}

function Suggestions({ attribute }: { attribute: CategoryAttributeDto }) {
  if (attribute.suggestedValues.length === 0) return null;
  return (
    <datalist id={`suggest-${attribute.id}`}>
      {attribute.suggestedValues.map((value) => (
        <option key={value} value={value} />
      ))}
    </datalist>
  );
}

/** The values offered for one variation attribute, e.g. Color: Negro, Blanco. */
function ValueChips({
  attribute,
  values,
  onChange,
}: {
  attribute: CategoryAttributeDto;
  values: string[];
  onChange: (values: string[]) => void;
}) {
  const [text, setText] = useState('');
  const add = () => {
    onChange(addValue(values, text));
    setText('');
  };
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">{attribute.name}</p>
      {values.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {values.map((value) => (
            <li
              key={value}
              className="flex items-center gap-1 rounded-full bg-secondary px-3 py-1 text-sm text-secondary-foreground"
            >
              {value}
              <button
                type="button"
                aria-label={fill(a.removeValue, { value })}
                onClick={() => onChange(values.filter((existing) => existing !== value))}
              >
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <Input
          aria-label={fill(a.addValueLabel, { name: attribute.name })}
          value={text}
          list={attribute.suggestedValues.length ? `suggest-${attribute.id}` : undefined}
          maxLength={80}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              add();
            }
          }}
          className="max-w-60"
          data-testid={`sell-value-${attribute.id}`}
        />
        <Button type="button" variant="outline" onClick={add}>
          {a.addValue}
        </Button>
      </div>
      <Suggestions attribute={attribute} />
    </div>
  );
}
