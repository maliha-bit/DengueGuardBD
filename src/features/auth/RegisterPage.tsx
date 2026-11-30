import { useEffect, useMemo, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { UserPlus } from 'lucide-react';
import { useForm, useWatch } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { useDivisions } from '@/api/queries';
import { ApiError } from '@/api/client';
import type { DivisionId } from '@/api/types';
import { useSession } from '@/app/session';
import { PageHeader } from '@/components/PageHeader';
import { Button, Card, Input, Select } from '@/components/ui';
import { isValidBdMobile, normalizePhone } from '@/features/donors/donorUtils';
import { useLocale } from '@/lib/useLocale';

function registerSchema() {
  return z.object({
    name: z.string().trim().min(1),
    email: z.string().trim().email(),
    password: z.string().min(8),
    phone: z.string().refine(isValidBdMobile),
    divisionId: z.string(),
    districtId: z.string().min(1),
    language: z.enum(['en', 'bn']),
  });
}
type RegisterValues = z.infer<ReturnType<typeof registerSchema>>;

export default function RegisterPage() {
  const { t, l } = useLocale();
  const navigate = useNavigate();
  const { registerAccount } = useSession();
  const divisions = useDivisions();
  const [serverError, setServerError] = useState<string | null>(null);
  const schema = useMemo(registerSchema, []);

  const {
    register,
    handleSubmit,
    control,
    setValue,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<RegisterValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: '',
      email: '',
      password: '',
      phone: '',
      divisionId: 'dhaka',
      districtId: '',
      language: 'en',
    },
  });

  const divisionId = useWatch({ control, name: 'divisionId' });
  const districtOptions = useMemo(
    () =>
      (divisions.data ?? []).find((d) => d.divisionId === divisionId)?.districts.map((d) => ({
        value: d.districtId,
        label: l(d.name),
      })) ?? [],
    [divisions.data, divisionId, l],
  );

  useEffect(() => {
    const first = districtOptions[0];
    if (!first) return;
    const current = getValues('districtId');
    if (!districtOptions.some((d) => d.value === current)) {
      setValue('districtId', first.value);
    }
  }, [divisionId, districtOptions, getValues, setValue]);

  const submit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      await registerAccount({
        name: values.name,
        email: values.email,
        password: values.password,
        phone: normalizePhone(values.phone),
        divisionId: values.divisionId as DivisionId,
        districtId: values.districtId,
        language: values.language,
      });
      navigate('/');
    } catch (error) {
      setServerError(
        error instanceof ApiError && error.status === 409
          ? t('auth.register.emailTaken')
          : t('auth.register.error'),
      );
    }
  });

  return (
    <>
      <PageHeader title={t('auth.register.title')} subtitle={t('auth.register.subtitle')} />
      <Card className="mx-auto max-w-md">
        <form noValidate onSubmit={submit} className="flex flex-col gap-4">
          <Input
            label={t('auth.register.name')}
            autoComplete="name"
            error={errors.name && t('auth.register.errors.name')}
            {...register('name')}
          />
          <Input
            type="email"
            label={t('auth.register.email')}
            autoComplete="email"
            error={errors.email && t('auth.register.errors.email')}
            {...register('email')}
          />
          <Input
            type="password"
            label={t('auth.register.password')}
            autoComplete="new-password"
            error={errors.password && t('auth.register.errors.password')}
            {...register('password')}
          />
          <Input
            label={t('auth.register.phone')}
            inputMode="tel"
            autoComplete="tel"
            placeholder="01XXXXXXXXX"
            error={errors.phone && t('auth.register.errors.phone')}
            {...register('phone')}
          />
          <Select
            label={t('auth.register.division')}
            options={(divisions.data ?? []).map((d) => ({ value: d.divisionId, label: l(d.name) }))}
            {...register('divisionId')}
          />
          <Select
            label={t('auth.register.district')}
            placeholder={divisions.isPending ? t('common.loading') : undefined}
            options={districtOptions}
            error={errors.districtId && t('auth.register.errors.district')}
            {...register('districtId')}
          />
          <Select
            label={t('auth.register.language')}
            options={[
              { value: 'en', label: t('common.english') },
              { value: 'bn', label: t('common.bangla') },
            ]}
            {...register('language')}
          />
          {serverError && (
            <p role="alert" className="text-sm text-brand-risk-high">
              {serverError}
            </p>
          )}
          <Button type="submit" leadingIcon={UserPlus} loading={isSubmitting}>
            {t('auth.register.submit')}
          </Button>
          <p className="text-sm text-brand-muted">
            {t('auth.register.loginPrompt')}{' '}
            <Link to="/login" className="font-medium text-brand-ink underline">
              {t('auth.register.loginLink')}
            </Link>
          </p>
        </form>
      </Card>
    </>
  );
}
