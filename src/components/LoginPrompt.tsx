import { LogIn } from 'lucide-react';
import { USE_MOCK } from '@/api/client';
import { useLoginAction } from '@/app/useLoginAction';
import { Button, Modal } from '@/components/ui';
import { useLocale } from '@/lib/useLocale';

/**
 * Asks a guest to log in, then calls onLoggedIn so the action can continue
 * (mock login until the auth phase).
 */
export function LoginPrompt({
  open,
  onClose,
  title,
  body,
  onLoggedIn,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  body: string;
  onLoggedIn?: () => void;
}) {
  const { t } = useLocale();
  const { login, labelKey } = useLoginAction();
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={body}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            leadingIcon={LogIn}
            onClick={() => {
              login();
              // Real mode navigates to /login instead of signing in; the caller's action only
              // makes sense once mock mode's instant signIn() has actually happened.
              if (USE_MOCK) onLoggedIn?.();
            }}
          >
            {t(labelKey)}
          </Button>
        </>
      }
    />
  );
}
