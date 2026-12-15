import { InjectionToken } from '@angular/core';

/** Shell behavior per environment, read at startup from config/shell.config.json. */
export interface ShellConfig {
  /** false: no login and no BFF session; every registered feature is open to everyone. */
  authentication: boolean;
  /** Where '/' goes: 'home' or the path of a registered feature. */
  startPath: string;
}

export const DEFAULT_SHELL_CONFIG: ShellConfig = { authentication: true, startPath: 'home' };

export const SHELL_CONFIG = new InjectionToken<ShellConfig>('SHELL_CONFIG', {
  factory: () => DEFAULT_SHELL_CONFIG,
});

export async function loadShellConfig(url: string, fetchFn: typeof fetch = fetch): Promise<ShellConfig> {
  try {
    const response = await fetchFn(url);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const data = (await response.json()) as Partial<ShellConfig> | null;
    return {
      authentication:
        typeof data?.authentication === 'boolean' ? data.authentication : DEFAULT_SHELL_CONFIG.authentication,
      startPath: typeof data?.startPath === 'string' ? data.startPath : DEFAULT_SHELL_CONFIG.startPath,
    };
  } catch (error) {
    // Without the file the shell keeps its secure default: login required, start at home
    console.error('The shell configuration could not be loaded', error);
    return DEFAULT_SHELL_CONFIG;
  }
}
