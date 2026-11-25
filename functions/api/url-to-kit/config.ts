import { parseCsvList, type UrlKitPagesEnv } from '../../lib/url-to-kit-auth';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
};

export const onRequestGet = async ({ env }: { env: UrlKitPagesEnv }) => {
  const enabled = env.URL_KIT_ENABLED === 'true' && Boolean(env.URL_KIT_WORKER);
  if (!enabled) {
    return new Response(JSON.stringify({ enabled: false }), { status: 200, headers: corsHeaders });
  }

  const rawAllowlist = parseCsvList(env.URL_KIT_ALLOWLIST_SUMMARY);
  const allowAnyPublicDomain = rawAllowlist.includes('*');
  const allowedDomains = rawAllowlist.filter(item => item !== '*');

  return new Response(
    JSON.stringify({
      enabled: true,
      turnstileSiteKey: env.TURNSTILE_SITE_KEY?.trim() || null,
      allowAnyPublicDomain,
      allowedDomains,
      defaultPerUserLimit: Math.max(1, Number(env.URL_KIT_DEFAULT_USER_LIMIT || 3)),
      freeTrialLimit: Math.max(1, Number(env.URL_KIT_FREE_TRIAL_LIMIT || 3)),
      proDailyLimit: Math.max(1, Number(env.URL_KIT_PRO_DAILY_LIMIT || 20)),
      inviteRequired: false,
    }),
    { status: 200, headers: corsHeaders }
  );
};

export const onRequestOptions = async () => {
  return new Response(null, { status: 204, headers: corsHeaders });
};
