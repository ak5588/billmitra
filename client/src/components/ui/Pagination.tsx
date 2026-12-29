import React from 'react';
import { Button } from './Button';

interface PaginationProps {
  page: number;
  hasMore: boolean;
  total?: number;
  onPageChange: (nextPage: number) => void;
}

export const Pagination: React.FC<PaginationProps> = ({
  page,
  hasMore,
  total,
  onPageChange,
}) => (
  <div className="px-4 py-3 border-t border-[var(--bm-border)] flex items-center justify-between gap-3 text-sm">
    <span className="text-[var(--bm-text-muted)]">
      Page {page}
      {typeof total === 'number' ? ` • ${total} total` : ''}
    </span>
    <div className="flex items-center gap-2">
      <Button
        variant="outline"
        size="sm"
        disabled={page <= 1}
        onClick={() => onPageChange(Math.max(1, page - 1))}
      >
        Previous
      </Button>
      <Button
        variant="outline"
        size="sm"
        disabled={!hasMore}
        onClick={() => onPageChange(page + 1)}
      >
        Next
      </Button>
    </div>
  </div>
);
