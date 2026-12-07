import { useEffect, useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Bell, KeyRound, RotateCw, Save, UserCog } from 'lucide-react';
import { useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { z } from 'zod';
import {
  useChangePassword,
  useCurrentUser,
  useDivisions,
  useUpdateLanguage,
  useUpdateNotificationPrefs,
  useUpdateProfile,
} from '@/api/queries';
import { USE_MOCK } from '@/api/client';
import type { DivisionId, NotificationPreferences, User } from '@/api/types';
import { RequireLogin } from '@/app/RequireLogin';
import { PageHeader } from '@/components/PageHeader';
import { QueryState } from '@/components/QueryState';
import { Button, Card, Input, Select, SkeletonCard, Switch, useToast } from '@/components/ui';
import { isValidBdMobile, normalizePhone } from '@/features/donors/donorUtils';
import { canShowIntro } from '@/features/intro/introEligibility';
import { requestIntroReplay } from '@/features/intro/introStorage';
import { useLocale } from '@/lib/useLocale';
import { HealthRecordSection } from './HealthRecordSection';

/** Account, security, notifications and health record (UC: edit profile). */
export default function ProfilePage() {
  const { t } = useLocale();
  return (
    <RequireLogin title={t('profile.title')} message={t('profile.loginMessage')}>
      <ProfileScreen />
    </RequireLogin>
  );
}

function ProfileScreen() {
  const { t } = useLocale();
  const user = useCurrentUser();

  return (
    <>
      <PageHeader title={t('profile.title')} subtitle={t('profile.subtitle')} />
      <QueryState
        query={user}
        skeleton={
          <div className="grid gap-4 lg:grid-cols-2">
            <SkeletonCard />
            <SkeletonCard />
          </div>
        }
        empty={null}
      >
        {(data) => (
          <div className="flex flex-col gap-4">
            <div className="grid items-start gap-4 lg:grid-cols-2">
              <AccountCard user={data} />
              <div className="flex flex-col gap-4">
                <PasswordCard />
                <NotificationsCard prefs={data.notificationPrefs} />
                <ReplayIntroCard />
              </div>
            </div>
            <HealthRecordSection role={data.role} />
          </div>
        )}
      </QueryState>
    </>
  );
}

type AccountErrorKey = 'name' | 'email' | 'phone' | 'district';

function accountSchema() {
  return z.object({
    name: z.string().trim().min(1, 'name' satisfies AccountErrorKey),
    email: z.string().trim().email('email' satisfies AccountErrorKey),
    phone: z.string().refine(isValidBdMobile, 'phone' satisfies AccountErrorKey),
    divisionId: z.string(),
    districtId: z.string().min(1, 'district' satisfies AccountErrorKey),
    language: z.enum(['en', 'bn']),
  });
}
type AccountValues = z.infer<ReturnType<typeof accountSchema>>;

function AccountCard({ user }: { user: User }) {
  const { t, l } = useLocale();
  const { i18n } = useTranslation();
  const toast = useToast();
  const divisions = useDivisions();
  const updateProfile = useUpdateProfile();
  const updateLanguage = useUpdateLanguage();
  const schema = useMemo(accountSchema, []);

  const {
    register,
    handleSubmit,
    control,
    setValue,
    getValues,
    formState: { errors },
  } = useForm<AccountValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: l(user.name),
      email: user.email,
      phone: user.phone,
      divisionId: user.divisionId,
      districtId: user.districtId,
      language: user.language,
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

  // Changing division invalidates the chosen district: fall back to the first one.
  useEffect(() => {
    const first = districtOptions[0];
    if (!first) return;
    const current = getValues('districtId');
    if (!districtOptions.some((d) => d.value === current)) {
      setValue('districtId', first.value);
    }
  }, [divisionId, districtOptions, getValues, setValue]);

  const err = (key?: string) =>
    key ? t(`profile.account.errors.${key as AccountErrorKey}`) : undefined;

  const saving = updateProfile.isPending || updateLanguage.isPending;

  const submit = handleSubmit((values) => {
    updateProfile.mutate(
      {
        name: values.name,
        email: values.email,
        phone: normalizePhone(values.phone),
        divisionId: values.divisionId as DivisionId,
        districtId: values.districtId,
      },
      {
        onSuccess: () => {
          if (values.language !== user.language) {
            updateLanguage.mutate(values.language, {
              onSuccess: () => void i18n.changeLanguage(values.language),
            });
          }
          toast({ tone: 'success', message: t('profile.account.saved') });
        },
        onError: () => toast({ tone: 'error', message: t('profile.account.saveError') }),
      },
    );
  });

  return (
    <Card title={t('profile.account.title')} titleAs="h2" icon={UserCog}>
      <form noValidate onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Input
          label={t('profile.account.name')}
          autoComplete="name"
          error={err(errors.name?.message)}
          className="sm:col-span-2"
          {...register('name')}
        />
        <Input
          type="email"
          label={t('profile.account.email')}
          autoComplete="email"
          disabled={!USE_MOCK}
          hint={!USE_MOCK ? t('profile.account.emailLocked') : undefined}
          error={err(errors.email?.message)}
          {...register('email')}
        />
        <Input
          label={t('profile.account.phone')}
          inputMode="tel"
          autoComplete="tel"
          placeholder="01XXXXXXXXX"
          error={err(errors.phone?.message)}
          {...register('phone')}
        />
        <Select
          label={t('profile.account.division')}
          options={(divisions.data ?? []).map((d) => ({ value: d.divisionId, label: l(d.name) }))}
          {...register('divisionId')}
        />
        <Select
          label={t('profile.account.district')}
          placeholder={divisions.isPending ? t('common.loading') : undefined}
          options={districtOptions}
          error={err(errors.districtId?.message)}
          {...register('districtId')}
        />
        <Select
          label={t('profile.account.language')}
          options={[
            { value: 'en', label: t('common.english') },
            { value: 'bn', label: t('common.bangla') },
          ]}
          className="sm:col-span-2"
          {...register('language')}
        />
        <Button
          type="submit"
          leadingIcon={Save}
          loading={saving}
          className="sm:col-span-2"
        >
          {t('profile.account.save')}
        </Button>
      </form>
    </Card>
  );
}

type PasswordErrorKey = 'current' | 'new' | 'confirm';

function passwordSchema() {
  return z
    .object({
      currentPassword: z.string().min(1, 'current' satisfies PasswordErrorKey),
      newPassword: z.string().min(8, 'new' satisfies PasswordErrorKey),
      confirmPassword: z.string(),
    })
    .refine((values) => values.newPassword === values.confirmPassword, {
      message: 'confirm' satisfies PasswordErrorKey,
      path: ['confirmPassword'],
    });
}
type PasswordValues = z.infer<ReturnType<typeof passwordSchema>>;

function PasswordCard() {
  const { t } = useLocale();
  const toast = useToast();
  const changePassword = useChangePassword();
  const schema = useMemo(passwordSchema, []);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<PasswordValues>({
    resolver: zodResolver(schema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });

  const err = (key?: string) =>
    key ? t(`profile.password.errors.${key as PasswordErrorKey}`) : undefined;

  const submit = handleSubmit((values) => {
    changePassword.mutate(
      { currentPassword: values.currentPassword, newPassword: values.newPassword },
      {
        onSuccess: () => {
          reset();
          toast({ tone: 'success', message: t('profile.password.saved') });
        },
        onError: (error) => {
          const wrong = error instanceof Error && error.message === 'WRONG_PASSWORD';
          toast({
            tone: 'error',
            message: wrong ? t('profile.password.wrong') : t('profile.password.saveError'),
          });
        },
      },
    );
  });

  return (
    <Card title={t('profile.password.title')} titleAs="h2" icon={KeyRound}>
      <form noValidate onSubmit={submit} className="grid gap-4">
        <Input
          type="password"
          label={t('profile.password.current')}
          autoComplete="current-password"
          error={err(errors.currentPassword?.message)}
          {...register('currentPassword')}
        />
        <Input
          type="password"
          label={t('profile.password.new')}
          autoComplete="new-password"
          error={err(errors.newPassword?.message)}
          {...register('newPassword')}
        />
        <Input
          type="password"
          label={t('profile.password.confirm')}
          autoComplete="new-password"
          error={err(errors.confirmPassword?.message)}
          {...register('confirmPassword')}
        />
        <Button type="submit" leadingIcon={Save} loading={changePassword.isPending}>
          {t('profile.password.save')}
        </Button>
      </form>
    </Card>
  );
}

const PREF_KEYS: Array<keyof NotificationPreferences> = [
  'appointmentReminders',
  'donorRequests',
  'reportUpdates',
];

function NotificationsCard({ prefs }: { prefs: NotificationPreferences }) {
  const { t } = useLocale();
  const toast = useToast();
  const update = useUpdateNotificationPrefs();

  const toggle = (key: keyof NotificationPreferences, checked: boolean) => {
    update.mutate(
      { ...prefs, [key]: checked },
      { onError: () => toast({ tone: 'error', message: t('profile.notifications.saveError') }) },
    );
  };

  return (
    <Card title={t('profile.notifications.title')} titleAs="h2" icon={Bell}>
      <div className="flex flex-col divide-y divide-brand-line">
        {PREF_KEYS.map((key) => (
          <div key={key} className="py-2 first:pt-0 last:pb-0">
            <Switch
              checked={prefs[key]}
              disabled={update.isPending}
              onChange={(checked) => toggle(key, checked)}
              label={t(`profile.notifications.${key}`)}
              description={t(`profile.notifications.${key}Hint`)}
            />
          </div>
        ))}
      </div>
    </Card>
  );
}

function ReplayIntroCard() {
  const { t } = useLocale();
  const navigate = useNavigate();
  const toast = useToast();

  const handleReplay = () => {
    requestIntroReplay();
    if (!canShowIntro()) {
      toast({ tone: 'info', message: t('profile.replayIntro.unavailable') });
    }
    navigate('/');
  };

  return (
    <Card title={t('profile.replayIntro.title')} titleAs="h2" icon={RotateCw}>
      <p className="text-sm text-brand-muted">{t('profile.replayIntro.description')}</p>
      <Button variant="secondary" leadingIcon={RotateCw} onClick={handleReplay} className="mt-3">
        {t('profile.replayIntro.button')}
      </Button>
    </Card>
  );
}
