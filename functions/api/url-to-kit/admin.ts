import {
  constantTimeMatchSecret,
  isProductionOriginHost,
  type UrlKitPagesEnv,
} from '../../lib/url-to-kit-auth';

const headers = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
};

async function authorizeEvalAdmin(request: Request, env: UrlKitPagesEnv): Promise<Response | null> {
  if (isProductionOriginHost(request)) {
    return new Response(JSON.stringify({ ok: false, error: 'Not found' }), { status: 404, headers });
  }
  if (env.URL_KIT_ENABLED !== 'true' || !env.URL_KIT_WORKER || !env.URL_KIT_INTERNAL_SECRET) {
    return new Response(JSON.stringify({ ok: false, error: 'Not configured' }), { status: 503, headers });
  }
  const provided = request.headers.get('X-Url-Kit-Eval-Secret') || undefined;
  if (!(await constantTimeMatchSecret(env.URL_KIT_INTERNAL_SECRET, provided))) {
    return new Response(JSON.stringify({ ok: false, error: 'Unauthorized' }), { status: 401, headers });
  }
  return null;
}

export const onRequestGet = async ({ request, env }: { request: Request; env: UrlKitPagesEnv }) => {
  const denied = await authorizeEvalAdmin(request, env);
  if (denied) return denied;
  const res = await env.URL_KIT_WORKER!.fetch('https://url-kit.internal/internal/admin/status', {
    method: 'GET',
    headers: { 'X-Url-Kit-Internal-Auth': env.URL_KIT_INTERNAL_SECRET!.trim() },
  });
  return new Response(await res.text(), { status: res.status, headers });
};

export const onRequestPost = async ({ request, env }: { request: Request; env: UrlKitPagesEnv }) => {
  const denied = await authorizeEvalAdmin(request, env);
  if (denied) return denied;
  const body = await request.text();
  const res = await env.URL_KIT_WORKER!.fetch('https://url-kit.internal/internal/admin/config', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Url-Kit-Internal-Auth': env.URL_KIT_INTERNAL_SECRET!.trim(),
    },
    body,
  });
  return new Response(await res.text(), { status: res.status, headers });
};
