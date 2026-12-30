import crypto from 'node:crypto';

declare const Netlify:
  | { env?: { get(key: string): string | undefined } }
  | undefined;

function getEnv(key: string): string {
  const fromNetlify = typeof Netlify !== 'undefined' ? Netlify?.env?.get(key) : undefined;
  return (fromNetlify || process.env[key] || '').trim();
}

function signCloudinaryParams(params: Record<string, string | number>, apiSecret: string): string {
  const payload = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== '')
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return crypto.createHash('sha1').update(payload + apiSecret).digest('hex');
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    },
  });
}

export default async (req: Request): Promise<Response> => {
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const cloudName = getEnv('CLOUDINARY_CLOUD_NAME');
  const apiKey = getEnv('CLOUDINARY_API_KEY');
  const apiSecret = getEnv('CLOUDINARY_API_SECRET');
  const folder = getEnv('CLOUDINARY_FOLDER').replace(/^\/+|\/+$/g, '');

  if (!cloudName || !apiKey || !apiSecret) {
    const missing = [
      !cloudName && 'CLOUDINARY_CLOUD_NAME',
      !apiKey && 'CLOUDINARY_API_KEY',
      !apiSecret && 'CLOUDINARY_API_SECRET',
    ].filter(Boolean);
    return jsonResponse(
      { error: `Missing Netlify env var(s): ${missing.join(', ')}. Trigger a redeploy after setting them.` },
      500
    );
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const paramsToSign: Record<string, string | number> = { timestamp };
  if (folder) paramsToSign.folder = folder;

  const signature = signCloudinaryParams(paramsToSign, apiSecret);

  return jsonResponse({
    cloudName,
    apiKey,
    folder,
    timestamp,
    signature,
  });
};

export const config = {
  path: '/api/sign',
  method: ['POST'],
};
