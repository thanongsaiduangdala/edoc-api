import { generateTempPassword, hashPassword, PASSWORD_RULE, verifyPassword } from './password.util';

describe('password.util', () => {
  it('verifies a password against its own hash', async () => {
    const hash = await hashPassword('Apb@2026');
    expect(hash.startsWith('scrypt$')).toBe(true);
    await expect(verifyPassword('Apb@2026', hash)).resolves.toBe(true);
  });

  it('rejects a wrong password and bad hashes', async () => {
    const hash = await hashPassword('Apb@2026');
    await expect(verifyPassword('apb@2026', hash)).resolves.toBe(false);
    await expect(verifyPassword('Apb@2026', null)).resolves.toBe(false);
    await expect(verifyPassword('Apb@2026', 'plain-text')).resolves.toBe(false);
  });

  it('makes temporary passwords that meet the password rule', () => {
    for (let i = 0; i < 50; i++) {
      expect(PASSWORD_RULE.test(generateTempPassword())).toBe(true);
    }
  });
});
