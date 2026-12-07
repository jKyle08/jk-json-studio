import { useMemo } from 'react';
import { useStudioStore } from '@/stores/useStudioStore';
import type { TemporaryDocument } from '@/types';

export function useOpenDocuments(): TemporaryDocument[] {
  const openDocumentIds = useStudioStore((s) => s.openDocumentIds);
  const temporaryDocuments = useStudioStore((s) => s.temporaryDocuments);

  return useMemo(
    () =>
      openDocumentIds
        .map((id) => temporaryDocuments[id])
        .filter((d): d is TemporaryDocument => Boolean(d)),
    [openDocumentIds, temporaryDocuments]
  );
}
