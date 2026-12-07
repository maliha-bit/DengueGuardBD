import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Siren } from 'lucide-react';
import { useEmergency } from '@/app/emergency';
import { Button } from '@/components/ui';
import { useDialog } from '@/components/ui/useDialog';
import { useLocale } from '@/lib/useLocale';
import { IntroErrorBoundary } from './IntroErrorBoundary';
import { MosquitoScene } from './MosquitoScene';

const AUTO_CONTINUE_MS = 3000;

/**
 * Full-screen first-visit intro: title, tagline, a 3D mosquito, Enter/Skip and the Emergency
 * button. Lazy-loaded (it pulls in three.js) and portalled to <body> so it sits above everything,
 * including the homepage rendered underneath it.
 */
export default function IntroOverlay({ onFinish }: { onFinish: () => void }) {
  const { t } = useLocale();
  const { openEmergency } = useEmergency();
  const panelRef = useRef<HTMLDivElement>(null);
  useDialog(true, onFinish, panelRef);

  useEffect(() => {
    const timer = setTimeout(onFinish, AUTO_CONTINUE_MS);
    return () => clearTimeout(timer);
  }, [onFinish]);

  return createPortal(
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="true"
      aria-label={t('common.appName')}
      tabIndex={-1}
      className="on-dark fixed inset-0 z-[200] flex flex-col items-center justify-between bg-brand-sidebar px-6 py-8 text-white sm:py-10"
    >
      <div className="flex w-full items-center justify-between">
        <span className="text-sm font-medium text-white/70">{t('common.appName')}</span>
        <Button
          variant="ghost"
          size="sm"
          onClick={onFinish}
          className="text-white hover:bg-white/10"
        >
          {t('intro.skip')}
        </Button>
      </div>

      <div className="flex w-full flex-1 items-center justify-center">
        <IntroErrorBoundary onError={onFinish}>
          <MosquitoScene onActivate={onFinish} label={t('intro.mosquitoLabel')} />
        </IntroErrorBoundary>
      </div>

      <div className="flex flex-col items-center gap-3 text-center">
        <h1 className="text-3xl font-semibold sm:text-4xl">{t('common.appName')}</h1>
        <p className="max-w-sm text-sm text-white/70">{t('intro.tagline')}</p>
        <Button onClick={onFinish} size="lg" className="mt-2">
          {t('intro.enter')}
        </Button>
      </div>

      <button
        type="button"
        onClick={openEmergency}
        aria-haspopup="dialog"
        className="fixed bottom-[calc(1.5rem+env(safe-area-inset-bottom))] right-4 z-10 inline-flex min-h-12 items-center gap-2 rounded-full bg-[#C9353A] px-5 text-sm font-semibold text-white shadow-lg shadow-black/20"
      >
        <Siren aria-hidden="true" className="h-5 w-5" />
        {t('emergency.fab')}
      </button>
    </div>,
    document.body,
  );
}
