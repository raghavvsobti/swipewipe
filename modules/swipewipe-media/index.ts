import { requireOptionalNativeModule } from 'expo';

type SwipeWipeMediaModule = {
  /** Moves gallery items (MediaStore ids) into DCIM/<folder>/. Returns how many moved. */
  moveToFolder(ids: string[], folder: string): Promise<number>;
};

export default requireOptionalNativeModule<SwipeWipeMediaModule>('SwipeWipeMedia');
