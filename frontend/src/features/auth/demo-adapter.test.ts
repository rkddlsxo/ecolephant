import { describe, expect, it } from 'vitest';
import { createDemoAdapter, DEMO_USER_KEY, demoToken } from './adapter';
import { resolveAuthConfig } from './config';

const accounts = [
  { id: 'demo1', password: 'pw1' },
  { id: 'demo2', password: 'pw2' },
];

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
    map,
  };
}

describe('demo accounts', () => {
  it('builds a stable guest token per account that the backend accepts', async () => {
    const one = await demoToken('demo1');
    expect(one).toMatch(/^guest-[A-Za-z0-9_-]{43}$/);
    expect(await demoToken('demo1')).toBe(one);
    expect(await demoToken('demo2')).not.toBe(one);
  });

  it('signs in only with a listed id and password', async () => {
    const adapter = createDemoAdapter(memoryStorage(), accounts);
    await expect(adapter.signIn('demo1', 'wrong')).rejects.toThrow();
    await expect(adapter.signIn('nobody', 'pw1')).rejects.toThrow();
    expect(await adapter.getToken()).toBeNull();

    await adapter.signIn(' demo1 ', 'pw1');
    expect(await adapter.getToken()).toBe(await demoToken('demo1'));
    expect(await adapter.getOwnerId()).toBe('demo:demo1');
  });

  it('restores the saved login after reload and forgets it on sign-out', async () => {
    const storage = memoryStorage();
    await createDemoAdapter(storage, accounts).signIn('demo2', 'pw2');
    expect(storage.map.get(DEMO_USER_KEY)).toBe('demo2');

    const reloaded = createDemoAdapter(storage, accounts);
    expect(await reloaded.restore()).toBe(true);
    expect(await reloaded.getToken()).toBe(await demoToken('demo2'));

    await reloaded.signOut();
    expect(await reloaded.getToken()).toBeNull();
    expect(await createDemoAdapter(storage, accounts).restore()).toBe(false);
  });

  it('ignores a saved id that is no longer in the list', async () => {
    const storage = memoryStorage();
    storage.setItem(DEMO_USER_KEY, 'removed');
    expect(await createDemoAdapter(storage, accounts).restore()).toBe(false);
  });

  it('resolves demo mode with the same address rules as guest mode', () => {
    expect(
      resolveAuthConfig(
        { DEV: false, VITE_AUTH_MODE: 'demo', VITE_API_BASE_URL: 'https://api.example.com' },
        'https://app.example.com',
      ),
    ).toEqual({ kind: 'demo', apiBaseUrl: 'https://api.example.com', localToken: null });
    expect(
      resolveAuthConfig(
        { DEV: false, VITE_AUTH_MODE: 'demo', VITE_API_BASE_URL: 'http://api.example.com' },
        'https://app.example.com',
      ),
    ).toEqual({ kind: 'unavailable' });
  });

  it('signs in locally with an account but talks to the server with the local token', async () => {
    const adapter = createDemoAdapter(memoryStorage(), accounts, 'local-token');
    await expect(adapter.signIn('demo1', 'wrong')).rejects.toThrow();
    await adapter.signIn('demo1', 'pw1');
    expect(await adapter.getToken()).toBe('local-token');
    expect(await adapter.getOwnerId()).toBe('demo:demo1');
    expect(await adapter.getDisplayName?.()).toBe('demo1');
  });
});
