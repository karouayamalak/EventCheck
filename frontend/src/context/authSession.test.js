import test from 'node:test';
import assert from 'node:assert/strict';

import { ApiError } from '../api/client.js';
import {
  deriveAuthRoles,
  hydrateSession,
  performLogin,
  performLogout,
  performRegister,
  restoreSession,
} from './authSession.js';
import { AUTH_TOKEN_STORAGE_KEY, getStoredToken, setStoredToken } from './tokenStorage.js';

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
}

test('restoreSession returns empty state when no token is stored', async () => {
  const storage = createMemoryStorage();
  const state = await restoreSession({ storage });
  assert.equal(state.user, null);
  assert.equal(state.token, null);
  assert.deepEqual(state.managedClubs, []);
  assert.deepEqual(state.organizerAssignments, []);
  assert.equal(state.error, null);
});

test('restoreSession hydrates user, managedClubs, and organizerAssignments', async () => {
  const storage = createMemoryStorage();
  setStoredToken('valid-jwt', storage);

  const mockUser = {
    id: 'u-1',
    email: 'mgr@estin.dz',
    full_name: 'Club Manager',
    platform_role: { code: 'USER', name: 'Standard User' },
  };
  const mockClubs = [{ id: 'c-1', name: 'ByteCraft', slug: 'bytecraft' }];
  const mockAssignments = [{ id: 'o-1', event_id: 'e-1', permissions: ['SCAN_TICKETS'] }];

  const state = await restoreSession({
    storage,
    getMe: async (t) => {
      assert.equal(t, 'valid-jwt');
      return mockUser;
    },
    getMyManagedClubs: async (t) => {
      assert.equal(t, 'valid-jwt');
      return mockClubs;
    },
    getMyOrganizerAssignments: async (t) => {
      assert.equal(t, 'valid-jwt');
      return mockAssignments;
    },
  });

  assert.equal(state.token, 'valid-jwt');
  assert.deepEqual(state.user, mockUser);
  assert.deepEqual(state.managedClubs, mockClubs);
  assert.deepEqual(state.organizerAssignments, mockAssignments);
  assert.equal(state.error, null);

  const roles = deriveAuthRoles(state.user, state.managedClubs, state.organizerAssignments);
  assert.deepEqual(roles, {
    isUniversityAdmin: false,
    isClubManager: true,
    isOrganizer: true,
  });
});

test('hydrateSession clears stored token on 401 Unauthorized', async () => {
  const storage = createMemoryStorage();
  setStoredToken('expired-jwt', storage);

  const state = await hydrateSession('expired-jwt', {
    storage,
    getMe: async () => {
      throw new ApiError('Could not validate credentials.', { status: 401 });
    },
    getMyManagedClubs: async () => [],
    getMyOrganizerAssignments: async () => [],
  });

  assert.equal(getStoredToken(storage), null);
  assert.equal(state.token, null);
  assert.equal(state.user, null);
  assert.equal(state.error, 'Could not validate credentials.');
});

test('hydrateSession preserves stored token on temporary network failure', async () => {
  const storage = createMemoryStorage();
  setStoredToken('valid-jwt', storage);

  const state = await hydrateSession('valid-jwt', {
    storage,
    getMe: async () => {
      throw new ApiError('Network error: unable to reach the EventCheck API.', {
        status: 0,
        isNetworkError: true,
      });
    },
    getMyManagedClubs: async () => [],
    getMyOrganizerAssignments: async () => [],
  });

  assert.equal(getStoredToken(storage), 'valid-jwt');
  assert.equal(state.token, 'valid-jwt');
  assert.equal(state.user, null);
  assert.equal(state.preservedTokenOnFailure, true);
  assert.match(state.error, /Network error/);
});

test('performLogin stores token, hydrates scopes, and performLogout clears it', async () => {
  const storage = createMemoryStorage();
  const adminUser = {
    id: 'admin-1',
    email: 'admin@estin.dz',
    full_name: 'Admin',
    platform_role: { code: 'UNIVERSITY_ADMIN', name: 'University Admin' },
  };

  const state = await performLogin('admin@estin.dz', 'Pass1234!', {
    storage,
    login: async () => ({ access_token: 'new-jwt', token_type: 'bearer' }),
    getMe: async () => adminUser,
    getMyManagedClubs: async () => [{ id: 'c-1' }],
    getMyOrganizerAssignments: async () => [],
  });

  assert.equal(storage.getItem(AUTH_TOKEN_STORAGE_KEY), 'new-jwt');
  assert.equal(state.user.email, 'admin@estin.dz');
  assert.deepEqual(deriveAuthRoles(state.user, state.managedClubs, state.organizerAssignments), {
    isUniversityAdmin: true,
    isClubManager: true,
    isOrganizer: false,
  });

  const loggedOut = performLogout({ storage });
  assert.equal(getStoredToken(storage), null);
  assert.equal(loggedOut.token, null);
  assert.equal(loggedOut.user, null);
});

test('performRegister returns created user without storing a token', async () => {
  const storage = createMemoryStorage();
  const user = await performRegister('new@estin.dz', 'Pass1234!', 'New User', 'STD-1', {
    register: async () => ({ id: 'u-2', email: 'new@estin.dz', full_name: 'New User' }),
  });

  assert.equal(user.id, 'u-2');
  assert.equal(getStoredToken(storage), null);
});
