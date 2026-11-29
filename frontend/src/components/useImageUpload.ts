import { useUploadAssets } from '../api/hooks';
import { describeError } from '../api/http';
import type { Asset } from '../api/types';
import { useToast } from './ui/Toast';

/** Sube imágenes al backend (que las guarda en MySQL) y avisa de los errores. */
export function useImageUpload() {
  const mutation = useUploadAssets();
  const toast = useToast();

  const upload = async (files: File[]): Promise<Asset[]> => {
    const images = files.filter((file) => file.type.startsWith('image/'));
    if (images.length === 0) {
      toast.error('Solo se admiten imágenes (PNG, JPEG o WebP)');
      return [];
    }
    try {
      return await mutation.mutateAsync(images);
    } catch (error) {
      toast.error(describeError(error));
      return [];
    }
  };

  return { upload, isUploading: mutation.isPending };
}
