import { zodResolver } from '@hookform/resolvers/zod';
import { Button } from '@renderer/components/ui/button';
import { Field, FieldContent, FieldError, FieldGroup, FieldLabel } from '@renderer/components/ui/field';
import { Input } from '@renderer/components/ui/input';
import { Switch } from '@renderer/components/ui/switch';
import { Textarea } from '@renderer/components/ui/textarea';
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/tooltip';
import type { GameFormProps, GameFormValues } from '@renderer/features/games/types';
import { api } from '@renderer/lib/api';
import { useDialogStore } from '@renderer/store/useDialogStore';
import { formatPatterns, parsePatterns } from '@shared/gameFilter';
import { FolderIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { type Control, Controller, useFieldArray, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';

/** The form edits filters as plain text; they are parsed into pattern lists on submit. */
interface SourceFormValue {
  id: string;
  label: string;
  localPath: string;
  patterns: string;
  enabled: boolean;
}

interface FormValues {
  name: string;
  driveFolderId: string | null;
  driveFolderPath: string | null;
  sources: SourceFormValue[];
}

const EMPTY_SOURCE: SourceFormValue = { id: '', label: '', localPath: '', patterns: '', enabled: false };

function toFormValues(values: GameFormValues | undefined, defaultLabel: string): FormValues {
  if (!values) return { name: '', driveFolderId: null, driveFolderPath: null, sources: [{ ...EMPTY_SOURCE, label: defaultLabel, enabled: true }] };
  return { ...values, sources: values.sources.map((s) => ({ id: s.id, label: s.label, localPath: s.localPath, patterns: formatPatterns(s.filter.patterns), enabled: s.enabled })) };
}

interface SourceFieldsProps {
  control: Control<FormValues>;
  index: number;
  canRemove: boolean;
  onRemove: () => void;
}

function SourceFields({ control, index, canRemove, onRemove }: SourceFieldsProps): React.JSX.Element {
  const { t } = useTranslation(['common', 'games']);
  const localPath = useWatch({ control, name: `sources.${index}.localPath` });
  const [resolved, setResolved] = useState<{ ok: true; path: string } | { ok: false; error: string } | null>(null);

  useEffect(() => {
    if (!localPath.trim()) {
      setResolved(null);
      return;
    }
    let cancelled = false;
    void api.system.expandPath(localPath).then((result) => {
      if (!cancelled) setResolved(result);
    });
    return () => {
      cancelled = true;
    };
  }, [localPath]);

  const handleBrowseLocal = async (onChange: (value: string) => void): Promise<void> => {
    const picked = await api.system.pickFolder();
    if (picked) onChange(await api.system.collapsePath(picked));
  };

  return (
    <div className="flex flex-col gap-3 rounded-md border p-3">
      <div className="flex items-start gap-2">
        <Controller
          name={`sources.${index}.label`}
          control={control}
          render={({ field, fieldState }) => (
            <Field className="flex-1" data-invalid={!!fieldState.error || undefined}>
              <FieldLabel htmlFor={`source-label-${index}`}>{t('games:form.sourceLabelLabel')}</FieldLabel>
              <FieldContent>
                <Input id={`source-label-${index}`} aria-invalid={!!fieldState.error || undefined} placeholder={t('games:form.sourceLabelPlaceholder')} {...field} />
                {fieldState.error && <FieldError>{fieldState.error.message}</FieldError>}
              </FieldContent>
            </Field>
          )}
        />
        <Controller
          name={`sources.${index}.enabled`}
          control={control}
          render={({ field }) => (
            <Field className="w-auto items-center">
              <FieldLabel htmlFor={`source-enabled-${index}`}>{t('games:form.sourceEnabledLabel')}</FieldLabel>
              <Switch id={`source-enabled-${index}`} checked={field.value} onCheckedChange={field.onChange} />
            </Field>
          )}
        />
        {canRemove && (
          <Button type="button" variant="ghost" size="icon" className="mt-6" onClick={onRemove}>
            <Trash2Icon />
            <span className="sr-only">{t('actions.remove')}</span>
          </Button>
        )}
      </div>

      <Controller
        name={`sources.${index}.localPath`}
        control={control}
        render={({ field, fieldState }) => (
          <Field data-invalid={!!fieldState.error || undefined}>
            <FieldLabel htmlFor={`source-path-${index}`}>{t('games:form.localPathLabel')}</FieldLabel>
            <FieldContent>
              <div className="flex gap-2">
                <Input id={`source-path-${index}`} aria-invalid={!!fieldState.error || undefined} placeholder="%APPDATA%\\Game\\Saves" {...field} />
                <Button type="button" variant="outline" onClick={() => handleBrowseLocal(field.onChange)}>
                  {t('actions.browse')}
                </Button>
              </div>
              {fieldState.error && <FieldError>{fieldState.error.message}</FieldError>}
              {resolved && (resolved.ok ? <p className="truncate text-xs text-muted-foreground">{t('games:form.resolvedPath', { path: resolved.path })}</p> : <FieldError>{resolved.error}</FieldError>)}
            </FieldContent>
          </Field>
        )}
      />

      <Controller
        name={`sources.${index}.patterns`}
        control={control}
        render={({ field }) => (
          <Field>
            <FieldLabel htmlFor={`source-filter-${index}`}>{t('games:form.filterLabel')}</FieldLabel>
            <FieldContent>
              <Textarea id={`source-filter-${index}`} rows={3} spellCheck={false} className="font-mono" placeholder={'*.log\nFolderA/*.log\nFolderB/\n!FolderB/keep.sav'} {...field} />
              <p className="text-xs text-muted-foreground">{t('games:form.filterHint')}</p>
            </FieldContent>
          </Field>
        )}
      />
    </div>
  );
}

export function GameForm({ defaultValues, isConnected, isPending, rootFolderId, rootFolderPath, onSubmit, onCancel }: GameFormProps): React.JSX.Element {
  const { t } = useTranslation(['common', 'games']);
  const openDriveFolderPicker = useDialogStore((state) => state.openDriveFolderPicker);

  const gameFormSchema = z.object({
    name: z.string().trim().min(1, t('games:form.nameRequired')),
    driveFolderId: z.string().nullable(),
    driveFolderPath: z.string().nullable(),
    sources: z
      .array(
        z.object({
          id: z.string(),
          label: z.string().trim().min(1, t('games:form.sourceLabelRequired')),
          localPath: z.string().trim().min(1, t('games:form.localPathRequired')),
          patterns: z.string(),
          enabled: z.boolean(),
        }),
      )
      .min(1)
      .refine((sources) => sources.some((s) => s.enabled), t('games:form.noSourceEnabled')),
  });

  const {
    control,
    handleSubmit,
    setValue,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(gameFormSchema),
    defaultValues: toFormValues(defaultValues, t('games:form.defaultSourceLabel')),
  });
  const { fields, append, remove } = useFieldArray({ control, name: 'sources' });

  const submit = handleSubmit((values) => {
    onSubmit({
      name: values.name,
      driveFolderId: values.driveFolderId,
      driveFolderPath: values.driveFolderPath,
      sources: values.sources.map((s) => ({ id: s.id, label: s.label.trim(), localPath: s.localPath.trim(), filter: { patterns: parsePatterns(s.patterns) }, enabled: s.enabled })),
    });
  });

  return (
    <form className="contents" onSubmit={submit}>
      <FieldGroup>
        <Controller
          name="name"
          control={control}
          render={({ field, fieldState }) => (
            <Field data-invalid={!!fieldState.error || undefined}>
              <FieldLabel htmlFor="game-name">{t('games:form.nameLabel')}</FieldLabel>
              <FieldContent>
                <Input id="game-name" aria-invalid={!!fieldState.error || undefined} placeholder={t('games:form.namePlaceholder')} {...field} />
                {fieldState.error && <FieldError>{fieldState.error.message}</FieldError>}
              </FieldContent>
            </Field>
          )}
        />

        <div className="flex flex-col gap-2">
          {fields.map((field, index) => (
            <SourceFields key={field.id} control={control} index={index} canRemove={fields.length > 1} onRemove={() => remove(index)} />
          ))}
          {errors.sources?.root && <FieldError>{errors.sources.root.message}</FieldError>}
          {errors.sources?.message && <FieldError>{errors.sources.message}</FieldError>}
          <p className="text-xs text-muted-foreground">{t('games:form.localPathHint')}</p>
          <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => append({ ...EMPTY_SOURCE })}>
            <PlusIcon data-icon="inline-start" />
            {t('games:form.addSource')}
          </Button>
        </div>

        <Controller
          name="driveFolderPath"
          control={control}
          render={({ field }) => (
            <Field>
              <FieldLabel htmlFor="game-drive-path">{t('games:form.driveSubfolderLabel')}</FieldLabel>
              <FieldContent>
                <div className="flex gap-2">
                  <Input id="game-drive-path" readOnly value={field.value ?? ''} placeholder={t('games:form.localPathPlaceholder')} />
                  {isConnected ? (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() =>
                        openDriveFolderPicker({
                          startParentId: rootFolderId ?? 'root',
                          startPath: rootFolderPath ?? 'My Drive',
                          currentFolderId: getValues('driveFolderId') ?? undefined,
                          currentFolderPath: getValues('driveFolderPath') ?? undefined,
                          onSelect: (folder) => {
                            setValue('driveFolderId', folder.id);
                            field.onChange(folder.path);
                          },
                        })
                      }
                    >
                      <FolderIcon data-icon="inline-start" />
                      {t('actions.choose')}
                    </Button>
                  ) : (
                    <Tooltip>
                      <TooltipTrigger render={<span tabIndex={0} />}>
                        <Button type="button" variant="outline" disabled className="pointer-events-none">
                          <FolderIcon data-icon="inline-start" />
                          {t('actions.choose')}
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>{t('games:form.connectDriveFirst')}</TooltipContent>
                    </Tooltip>
                  )}
                </div>
              </FieldContent>
            </Field>
          )}
        />
      </FieldGroup>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onCancel}>
          {t('actions.cancel')}
        </Button>
        <Button type="submit" disabled={isSubmitting || isPending}>
          {t('actions.save')}
        </Button>
      </div>
    </form>
  );
}
