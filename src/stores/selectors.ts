import type { StudioStoreState } from './useStudioStore';
import type { TemporaryDocument } from '@/types';

export const selectActiveDocument = (state: StudioStoreState): TemporaryDocument | null => {
  if (!state.activeDocumentId) return null;
  return state.temporaryDocuments[state.activeDocumentId] ?? null;
};

export const selectOpenDocuments = (state: StudioStoreState): TemporaryDocument[] => {
  return state.openDocumentIds
    .map((id) => state.temporaryDocuments[id])
    .filter((d): d is TemporaryDocument => Boolean(d));
};

export const selectHasDirtyDocuments = (state: StudioStoreState): boolean => {
  return state.openDocumentIds.some((id) => state.temporaryDocuments[id]?.isDirty);
};
