const encoder = new TextEncoder();
const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
const fromHex = value => Uint8Array.from(value.match(/../g), byte => parseInt(byte, 16));

async function derive(password, salt) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    {name:'PBKDF2', hash:'SHA-256', iterations:100000, salt:fromHex(salt)}, key, 256
  );
  return hex(new Uint8Array(bits));
}

export async function hashPassword(password) {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  return {salt, hash:await derive(password, salt)};
}

export async function matchesPassword(password, credential) {
  const actual = await derive(password, credential.salt);
  let difference = 0;
  for (let i = 0; i < actual.length; i++) difference |= actual.charCodeAt(i) ^ credential.hash.charCodeAt(i);
  return difference === 0;
}

export const passwordHint = 'Usa entre 8 y 128 caracteres, con al menos una letra y un número.';
export const validPassword = value => typeof value === 'string' && value.length >= 8 && value.length <= 128 && /\p{L}/u.test(value) && /\p{N}/u.test(value);
export const temporaryPassword = () => 'As7!' + hex(crypto.getRandomValues(new Uint8Array(12)));
