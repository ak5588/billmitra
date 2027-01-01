import React from 'react';
import type { ActionFeedbackState } from '../types';
import { CloseIcon } from '../../../components/ui/Icons';

interface DocumentActionFeedbackProps {
  feedback: ActionFeedbackState;
  onDismiss: () => void;
}

const TONE_CLASSES: Record<ActionFeedbackState['kind'], string> = {
  idle: '',
  preparing:
    'bg-[var(--bm-primary-soft)] text-[var(--bm-primary-soft-text)] border border-[var(--bm-border)]',
  success:
    'bg-[var(--bm-success-soft)] text-[var(--bm-success-text)] border border-transparent',
  info:
    'bg-[var(--bm-primary-soft)] text-[var(--bm-primary-soft-text)] border border-transparent',
  warning:
    'bg-[var(--bm-warning-soft)] text-[var(--bm-warning-text)] border border-transparent',
  error:
    'bg-[var(--bm-danger-soft)] text-[var(--bm-danger-text)] border border-transparent',
};

export const DocumentActionFeedback: React.FC<DocumentActionFeedbackProps> = ({
  feedback,
  onDismiss,
}) => {
  if (feedback.kind === 'idle' || !feedback.message) return null;

  return (
    <div
      role={feedback.kind === 'error' ? 'alert' : 'status'}
      aria-live={feedback.kind === 'error' ? 'assertive' : 'polite'}
      className={`rounded-lg px-4 py-2.5 text-xs sm:text-sm flex items-start justify-between gap-3 ${TONE_CLASSES[feedback.kind]}`}
    >
      <div className="space-y-1.5 min-w-0">
        <p>{feedback.message}</p>
        {feedback.fallbackPdfUrl && (
          <a
            href={feedback.fallbackPdfUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block font-semibold underline hover:opacity-80"
          >
            Open PDF in New Tab
          </a>
        )}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss message"
        className="shrink-0 p-1 rounded hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
      >
        <CloseIcon className="w-4 h-4" />
      </button>
    </div>
  );
};
