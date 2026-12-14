import { describe, expect, it } from 'vitest';
import { resolveAuthConfig } from './config';

describe('authentication configuration', () => {
  const loopback = 'http://127.0.0.1:5173';

  it("shows the login page locally and then uses this computer's local token", () => {
    const local = { kind: 'demo', apiBaseUrl: '', localToken: 'local-test-token' };
    expect(
      resolveAuthConfig({ DEV: true, VITE_LOCAL_TOKEN: 'local-test-token' }, loopback),
    ).toEqual(local);
    expect(
      resolveAuthConfig(
        { DEV: true, VITE_AUTH_MODE: 'demo', VITE_LOCAL_TOKEN: 'local-test-token' },
        loopback,
      ),
    ).toEqual(local);
  });

  it('uses per-account tokens when a local page talks to a remote dev server', () => {
    expect(
      resolveAuthConfig(
        {
          DEV: true,
          VITE_AUTH_MODE: 'demo',
          VITE_LOCAL_TOKEN: 'local-test-token',
          VITE_API_BASE_URL: 'https://api.example.invalid',
        },
        loopback,
      ),
    ).toEqual({ kind: 'demo', apiBaseUrl: 'https://api.example.invalid', localToken: null });
  });

  it('allows camera-only preview on loopback without a backend token', () => {
    expect(resolveAuthConfig({ DEV: true }, loopback)).toEqual({ kind: 'preview', apiBaseUrl: '' });
    expect(resolveAuthConfig({ DEV: true }, 'https://remote.example.invalid').kind).toBe(
      'unavailable',
    );
  });

  it('never enables a local token in a production build or on a remote origin', () => {
    const production = resolveAuthConfig(
      { DEV: false, VITE_LOCAL_TOKEN: 'local-test-token' },
      loopback,
    );
    const remoteOrigin = resolveAuthConfig(
      { DEV: true, VITE_LOCAL_TOKEN: 'local-test-token' },
      'https://example.invalid',
    );
    const remoteApi = resolveAuthConfig(
      {
        DEV: true,
        VITE_LOCAL_TOKEN: 'local-test-token',
        VITE_API_BASE_URL: 'https://example.invalid',
      },
      loopback,
    );
    for (const result of [production, remoteOrigin, remoteApi]) {
      expect(result.kind).toBe('unavailable');
      expect(JSON.stringify(result)).not.toContain('local-test-token');
    }
  });

  it('no longer offers Cognito', () => {
    expect(
      resolveAuthConfig(
        { DEV: false, VITE_AUTH_MODE: 'cognito', VITE_API_BASE_URL: 'https://api.example.invalid' },
        'https://app.example.invalid',
      ).kind,
    ).toBe('unavailable');
  });

  it('rejects loopback APIs from a public login page, including alternate loopback names', () => {
    const localApis = [
      'http://127.0.0.1:5000',
      'https://127.0.0.2',
      'https://0.0.0.0',
      'https://[::]',
      'https://localhost.',
      'https://app.localhost',
      'https://[::1]',
      'https://[::ffff:127.0.0.1]',
    ];
    for (const DEV of [true, false]) {
      for (const VITE_API_BASE_URL of localApis) {
        expect(
          resolveAuthConfig(
            { DEV, VITE_AUTH_MODE: 'demo', VITE_API_BASE_URL },
            'https://app.example.invalid',
          ).kind,
        ).toBe('unavailable');
      }
    }
  });

  it('does not mistake a public hostname beginning with 127 for a loopback address', () => {
    expect(
      resolveAuthConfig(
        { DEV: false, VITE_AUTH_MODE: 'demo', VITE_API_BASE_URL: 'https://127.example.invalid' },
        'https://app.example.invalid',
      ),
    ).toEqual({ kind: 'demo', apiBaseUrl: 'https://127.example.invalid', localToken: null });
  });

  it('requires HTTPS in a production build while allowing loopback development', () => {
    const env = { VITE_AUTH_MODE: 'demo', VITE_API_BASE_URL: 'http://127.0.0.1:5000' };
    expect(resolveAuthConfig({ ...env, DEV: false }, loopback).kind).toBe('unavailable');
    expect(resolveAuthConfig({ ...env, DEV: true }, loopback).kind).toBe('demo');
  });

  it('allows guest mode only on HTTPS pages with an HTTPS API', () => {
    const env = {
      DEV: false,
      VITE_AUTH_MODE: 'guest',
      VITE_API_BASE_URL: 'https://abc.execute-api.ap-northeast-2.amazonaws.com',
    };
    expect(resolveAuthConfig(env, 'https://main.example.amplifyapp.com')).toEqual({
      kind: 'guest',
      apiBaseUrl: env.VITE_API_BASE_URL,
    });
    expect(resolveAuthConfig(env, 'http://example.invalid').kind).toBe('unavailable');
    expect(
      resolveAuthConfig(
        { ...env, VITE_API_BASE_URL: 'http://api.example.invalid' },
        'https://main.example.amplifyapp.com',
      ).kind,
    ).toBe('unavailable');
    expect(
      resolveAuthConfig({ ...env, VITE_API_BASE_URL: '' }, 'https://main.example.amplifyapp.com')
        .kind,
    ).toBe('unavailable');
    expect(
      resolveAuthConfig(
        { ...env, VITE_API_BASE_URL: 'https://127.0.0.1:5000' },
        'https://main.example.amplifyapp.com',
      ).kind,
    ).toBe('unavailable');
  });
});
