import { describe, expect, it } from 'vitest';
import { formAccount } from '../src/lib/txAccount';

const accts = [{ id: 'acct1' }, { id: 'crypto' }];

describe('formAccount (which account a new transaction goes into)', () => {
  it('follows the account filter, so the new row shows in the list being viewed', () => {
    expect(formAccount(accts, undefined, 'crypto')).toBe('crypto');
    expect(formAccount(accts, 'acct1', 'crypto')).toBe('crypto');
  });

  it('keeps the chosen account when viewing all accounts', () => {
    expect(formAccount(accts, 'crypto', 'all')).toBe('crypto');
  });

  it('falls back to the first account when the chosen one was deleted or never set', () => {
    expect(formAccount(accts, 'gone', 'all')).toBe('acct1');
    expect(formAccount(accts, undefined, 'all')).toBe('acct1');
    expect(formAccount(accts, 'acct1', 'gone')).toBe('acct1');
  });

  it('returns undefined when there are no accounts', () => {
    expect(formAccount([], 'acct1', 'all')).toBeUndefined();
  });
});
