import { describe, expect, it } from 'vitest';
import { createAuthAdapter, GUEST_TOKEN_KEY, guestToken } from './adapter';

describe('auth adapters', () => {
  it('shows the login page first in local runs and then uses the local token', async () => {
    const adapter = (await createAuthAdapter({
      kind: 'demo',
      apiBaseUrl: '',
      localToken: 'test',
    }))!;
    expect(adapter.kind).toBe('demo');
    expect(await adapter.restore()).toBe(false);
    expect(await adapter.getToken()).toBeNull();
  });

  it('offers camera-only preview without credentials', async () => {
    const adapter = (await createAuthAdapter({ kind: 'preview', apiBaseUrl: '' }))!;
    expect(await adapter.restore()).toBe(true);
    expect(await adapter.getOwnerId()).toBe('preview');
    expect(await adapter.getToken()).toBeNull();
  });

  it('keeps one random device token per browser in guest mode', async () => {
    const memory = new Map<string, string>();
    const storage = {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => void memory.set(key, value),
    };
    const first = guestToken(storage);
    expect(first).toMatch(/^guest-[A-Za-z0-9_-]{43}$/);
    expect(memory.get(GUEST_TOKEN_KEY)).toBe(first);
    expect(guestToken(storage)).toBe(first);
    expect(guestToken({ getItem: () => null, setItem: () => undefined })).not.toBe(first);
    memory.set(GUEST_TOKEN_KEY, 'tampered');
    expect(guestToken(storage)).not.toBe('tampered');
  });

  it('still works for the tab when storage is blocked', () => {
    const blocked = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(guestToken(blocked)).toMatch(/^guest-[A-Za-z0-9_-]{43}$/);
    expect(guestToken(null)).toMatch(/^guest-[A-Za-z0-9_-]{43}$/);
  });

  it('lets guests in without a login', async () => {
    const adapter = (await createAuthAdapter({
      kind: 'guest',
      apiBaseUrl: 'https://api.example.invalid',
    }))!;
    expect(adapter.kind).toBe('guest');
    expect(await adapter.restore()).toBe(true);
    expect(await adapter.getToken()).toMatch(/^guest-/);
    expect(await adapter.getToken()).toBe(await adapter.getToken());
  });
});
