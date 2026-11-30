import { beforeEach, describe, expect, it } from 'vitest';
import { mockApi, resetMockState } from './handlers';

beforeEach(() => {
  resetMockState();
});

describe('mock auth (simulated accounts only)', () => {
  it('login signs the demo citizen in and returns a user, in mock mode', async () => {
    const user = await mockApi.login({ email: 'anyone@example.com', password: 'whatever' });
    expect(user.role).toBe('citizen');
  });

  it('register signs the new (demo) citizen in and returns a user, in mock mode', async () => {
    const user = await mockApi.register({
      name: 'Rafi',
      email: 'r@example.com',
      password: 'longenough',
      divisionId: 'dhaka',
      districtId: 'dhaka-metro',
      language: 'en',
    });
    expect(user.role).toBe('citizen');
  });
});
