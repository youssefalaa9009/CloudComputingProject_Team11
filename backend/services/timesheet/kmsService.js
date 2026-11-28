const { KMSClient, EncryptCommand, DecryptCommand } = require('@aws-sdk/client-kms');
const { ApiError } = require('../../shared/errors');

const kms = new KMSClient({});
const KEY_ID = process.env.KMS_KEY_ID || 'alias/timesheet-notes';
const PREFIX = 'enc:';

async function encryptText(text) {
  if (!text) return text;
  try {
    const out = await kms.send(new EncryptCommand({ KeyId: KEY_ID, Plaintext: Buffer.from(text, 'utf8') }));
    return PREFIX + Buffer.from(out.CiphertextBlob).toString('base64');
  } catch (error) {
    console.error('kms encrypt failed', error.name, error.message);
    throw new ApiError(503, 'ENCRYPTION_UNAVAILABLE', 'The entry could not be saved because the encryption key is not available.');
  }
}

async function decryptText(value) {
  if (!value || !value.startsWith(PREFIX)) return value;
  try {
    const out = await kms.send(new DecryptCommand({ CiphertextBlob: Buffer.from(value.slice(PREFIX.length), 'base64') }));
    return Buffer.from(out.Plaintext).toString('utf8');
  } catch (error) {
    console.error('kms decrypt failed', error.name, error.message);
    return '[encrypted - key not available]';
  }
}

module.exports = { encryptText, decryptText };
