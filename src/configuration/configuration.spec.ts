import { DEFAULT_SHELL_CONFIG, loadShellConfig } from './index';

const respond = (body: unknown, ok = true) =>
  vi.fn().mockResolvedValue({ ok, status: ok ? 200 : 404, json: () => Promise.resolve(body) }) as unknown as typeof fetch;

describe('loadShellConfig', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('should read the configuration', async () => {
    expect(await loadShellConfig('x', respond({ authentication: false, startPath: 'administracion' }))).toEqual({
      authentication: false,
      startPath: 'administracion',
    });
  });

  it('should keep the default for missing or malformed values', async () => {
    expect(await loadShellConfig('x', respond({ authentication: 'no', startPath: 7 }))).toEqual(DEFAULT_SHELL_CONFIG);
    expect(await loadShellConfig('x', respond({ startPath: 'wallet' }))).toEqual({
      authentication: true,
      startPath: 'wallet',
    });
  });

  it('should require authentication when the file cannot be loaded', async () => {
    expect(await loadShellConfig('x', respond(null, false))).toEqual(DEFAULT_SHELL_CONFIG);
    expect(await loadShellConfig('x', vi.fn().mockRejectedValue(new Error('offline')))).toEqual(DEFAULT_SHELL_CONFIG);
    expect(DEFAULT_SHELL_CONFIG.authentication).toBe(true);
  });
});
