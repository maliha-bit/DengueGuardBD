import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { LogIn } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { ApiError } from '@/api/client';
import { useSession } from '@/app/session';
import { PageHeader } from '@/components/PageHeader';
import { Button, Card, Input } from '@/components/ui';
import { isStaffRole, PORTAL_PATH } from '@/lib/access';
import { useLocale } from '@/lib/useLocale';

function loginSchema() {
  return z.object({
    email: z.string().trim().email(),
    password: z.string().min(1),
  });
}
type LoginValues = z.infer<ReturnType<typeof loginSchema>>;

export default function LoginPage() {
  const { t } = useLocale();
  const navigate = useNavigate();
  const { loginWithCredentials } = useSession();
  const [serverError, setServerError] = useState<string | null>(null);
  const schema = loginSchema();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({
    resolver: zodResolver(schema),
    defaultValues: { email: '', password: '' },
  });

  const submit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      const user = await loginWithCredentials(values);
      navigate(isStaffRole(user.role) ? PORTAL_PATH[user.role] : '/');
    } catch (error) {
      setServerError(
        error instanceof ApiError && error.status === 401
          ? t('auth.login.invalidCredentials')
          : t('auth.login.error'),
      );
    }
  });

  return (
    <>
      <PageHeader title={t('auth.login.title')} subtitle={t('auth.login.subtitle')} />
      <Card className="mx-auto max-w-md">
        <form noValidate onSubmit={submit} className="flex flex-col gap-4">
          <Input
            type="email"
            label={t('auth.login.email')}
            autoComplete="email"
            error={errors.email && t('auth.login.emailError')}
            {...register('email')}
          />
          <Input
            type="password"
            label={t('auth.login.password')}
            autoComplete="current-password"
            error={errors.password && t('auth.login.passwordError')}
            {...register('password')}
          />
          {serverError && (
            <p role="alert" className="text-sm text-brand-risk-high">
              {serverError}
            </p>
          )}
          <Button type="submit" leadingIcon={LogIn} loading={isSubmitting}>
            {t('auth.login.submit')}
          </Button>
          <p className="text-sm text-brand-muted">
            {t('auth.login.registerPrompt')}{' '}
            <Link to="/register" className="font-medium text-brand-ink underline">
              {t('auth.login.registerLink')}
            </Link>
          </p>
        </form>
      </Card>
    </>
  );
}
