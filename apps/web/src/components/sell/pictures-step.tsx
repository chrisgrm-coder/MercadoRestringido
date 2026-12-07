'use client';

import type { PictureDto } from '@mr/contracts';
import { ChevronLeft, ChevronRight, ImagePlus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { errorMessage, fill, getDictionary } from '@/i18n';
import { ApiError, uploadFile } from '@/lib/client-api';
import { MAX_PICTURE_BYTES, MAX_PICTURES, move } from '@/lib/listing-form';
import type { StepProps } from './listing-wizard';
import { StepActions } from './step-actions';

const t = getDictionary().sellForm.pictures;

/** Uploads pictures one by one (checked here first: the proxy cuts bodies over 10 MB). */
export function PicturesStep({ draft, update, onNext, onBack }: StepProps) {
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  // Uploads finish one after another; keep the latest list without waiting for a re-render.
  const pictures = useRef(draft.pictures);
  useEffect(() => {
    pictures.current = draft.pictures;
  }, [draft.pictures]);

  async function upload(files: FileList | null) {
    if (!files) return;
    const found: string[] = [];
    for (const file of Array.from(files)) {
      if (pictures.current.length >= MAX_PICTURES) {
        found.push(t.limit);
        break;
      }
      if (!file.type.startsWith('image/') && file.type !== '') {
        found.push(fill(t.notImage, { name: file.name }));
        continue;
      }
      if (file.size > MAX_PICTURE_BYTES) {
        found.push(fill(t.tooBig, { name: file.name }));
        continue;
      }
      setUploading(file.name);
      try {
        const picture = await uploadFile<PictureDto>('/api/v1/pictures', file);
        pictures.current = [...pictures.current, picture];
        update({ pictures: pictures.current });
      } catch (error) {
        found.push(
          fill(t.failed, {
            name: file.name,
            message: errorMessage(error instanceof ApiError ? error : null),
          }),
        );
      }
    }
    setUploading(null);
    setProblems(found);
    if (input.current) input.current.value = '';
  }

  function next() {
    if (draft.pictures.length === 0) {
      setProblems([t.required]);
      return;
    }
    onNext();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle id="wizard-step-title">{t.title}</CardTitle>
        <p className="text-sm text-muted-foreground">{t.intro}</p>
      </CardHeader>
      <CardContent className="space-y-4">
        {problems.length > 0 && (
          <Alert variant="error">
            <ul>
              {problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          </Alert>
        )}
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="sell-pictures">
          {draft.pictures.map((picture, index) => (
            <li key={picture.id} className="relative overflow-hidden rounded-lg border bg-muted">
              {/* eslint-disable-next-line @next/next/no-img-element -- local uploads */}
              <img src={picture.url} alt="" className="aspect-square w-full object-cover" />
              {index === 0 && <Badge className="absolute left-2 top-2">{t.cover}</Badge>}
              <div className="absolute inset-x-0 bottom-0 flex justify-between bg-card/90 p-1">
                <button
                  type="button"
                  aria-label={t.moveLeft}
                  disabled={index === 0}
                  onClick={() => update({ pictures: move(draft.pictures, index, -1) })}
                  className="rounded p-1 hover:bg-muted disabled:opacity-30"
                >
                  <ChevronLeft className="size-4" />
                </button>
                <button
                  type="button"
                  aria-label={t.remove}
                  onClick={() =>
                    update({ pictures: draft.pictures.filter((p) => p.id !== picture.id) })
                  }
                  className="rounded p-1 hover:bg-muted"
                >
                  <X className="size-4" />
                </button>
                <button
                  type="button"
                  aria-label={t.moveRight}
                  disabled={index === draft.pictures.length - 1}
                  onClick={() => update({ pictures: move(draft.pictures, index, 1) })}
                  className="rounded p-1 hover:bg-muted disabled:opacity-30"
                >
                  <ChevronRight className="size-4" />
                </button>
              </div>
            </li>
          ))}
        </ul>
        {uploading && (
          <p className="text-sm text-muted-foreground" role="status">
            {fill(t.uploading, { name: uploading })}
          </p>
        )}
        {draft.pictures.length < MAX_PICTURES && (
          <label className={buttonVariants({ variant: 'outline' })}>
            <ImagePlus className="size-4" /> {t.choose}
            <input
              ref={input}
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              disabled={uploading !== null}
              onChange={(event) => void upload(event.target.files)}
              data-testid="sell-picture-input"
            />
          </label>
        )}
        <StepActions onBack={onBack} onNext={next} disabled={uploading !== null} />
      </CardContent>
    </Card>
  );
}
