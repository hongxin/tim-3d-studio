import os from 'node:os';
import path from 'node:path';

const DATA_DIR_NAME = '.tim-3d-studio';

/** Default persistent location for studio documents (outside the installed package). */
export function defaultStateDir(): string {
  return path.join(os.homedir(), DATA_DIR_NAME, 'sessions');
}

/** Default export folder (outside the installed package). */
export function defaultExportDir(): string {
  return path.join(os.homedir(), DATA_DIR_NAME, 'exports');
}
