/**
 * Signed Cloudinary REST upload service (Node 22 native fetch + FormData + crypto).
 * Supports images, voice/audio (Cloudinary resource_type: "video"), and documents ("raw" or "auto").
 * Falls back cleanly (returns null) when CLOUDINARY_CLOUD_NAME / KEY / SECRET are incomplete.
 */
const crypto = require('crypto');

const getConfig = () => {
  const cloudName = String(process.env.CLOUDINARY_CLOUD_NAME || '').trim();
  const apiKey = String(process.env.CLOUDINARY_API_KEY || '').trim();
  const apiSecret = String(process.env.CLOUDINARY_API_SECRET || '').trim();
  return { cloudName, apiKey, apiSecret, configured: Boolean(cloudName && apiKey && apiSecret) };
};

const isConfigured = () => getConfig().configured;

const signParams = (params, apiSecret) => {
  const sorted = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && params[k] !== '')
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return crypto.createHash('sha1').update(`${sorted}${apiSecret}`).digest('hex');
};

/**
 * Upload a Buffer to Cloudinary.
 * @param {Buffer} buffer
 * @param {Object} opts
 * @param {string} opts.filename - Original filename
 * @param {string} opts.mimeType - MIME type
 * @param {string} [opts.folder='zentrio/uploads']
 * @param {'image'|'video'|'raw'|'auto'} [opts.resourceType='auto']
 * @returns {Promise<{url:string,publicId:string,resourceType:string,bytes:number,format:string}|null>}
 */
async function uploadBuffer(buffer, { filename, mimeType = 'application/octet-stream', folder = 'zentrio/uploads', resourceType = 'auto' } = {}) {
  const { cloudName, apiKey, apiSecret, configured } = getConfig();
  if (!configured) return null;
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('Cannot upload an empty file to Cloudinary.');
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const cleanFolder = String(folder || 'zentrio/uploads').replace(/[^a-zA-Z0-9/_-]/g, '_');
  const paramsToSign = { folder: cleanFolder, timestamp };
  const signature = signParams(paramsToSign, apiSecret);

  const form = new FormData();
  form.append('file', new Blob([buffer], { type: mimeType }), filename || 'upload');
  form.append('api_key', apiKey);
  form.append('timestamp', String(timestamp));
  form.append('folder', cleanFolder);
  form.append('signature', signature);

  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/${resourceType}/upload`;
  const res = await fetch(endpoint, { method: 'POST', body: form });
  const data = await res.json().catch(() => ({}));

  if (!res.ok || !data.secure_url) {
    const msg = data?.error?.message || `Cloudinary upload failed (HTTP ${res.status})`;
    throw new Error(msg);
  }

  return {
    url: data.secure_url,
    publicId: data.public_id,
    resourceType: data.resource_type || resourceType,
    bytes: Number(data.bytes) || buffer.length,
    format: data.format || '',
  };
}

module.exports = { isConfigured, uploadBuffer, getConfig };
