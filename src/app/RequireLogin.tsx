import type { ReactNode } from 'react';
import { Lock, LogIn } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { USE_MOCK } from '@/api/client';
import { PageHeader } from '@/components/PageHeader';
import { Button, Card, EmptyState } from '@/components/ui';
import { useLocale } from '@/lib/useLocale';
import { useSession } from './session';

/** Shows children only to logged-in users; guests get a login card. */
export function RequireLogin({
  title,
  message,
  children,
}: {
  title: string;
  message: string;
  children: ReactNode;
}) {
  const { t } = useLocale();
  const { isLoggedIn, signIn } = useSession();
  const navigate = useNavigate();
  if (isLoggedIn) return <>{children}</>;
  return (
    <>
      <PageHeader title={title} />
      <Card>
        <EmptyState
          icon={Lock}
          title={t('session.requiredTitle')}
          message={message}
          action={
            <Button
              leadingIcon={LogIn}
              onClick={USE_MOCK ? signIn : () => navigate('/login')}
            >
              {t(USE_MOCK ? 'session.logInDemo' : 'session.logIn')}
            </Button>
          }
        />
      </Card>
    </>
  );
}
