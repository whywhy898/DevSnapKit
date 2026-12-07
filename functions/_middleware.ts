// Pages `_redirects` cannot do domain-level redirects. www stays on apex with a 301.

export function wwwRedirectTarget(requestUrl: string): string | null {
  let url: URL;
  try { url = new URL(requestUrl); } catch { return null; }
  if (url.hostname.toLowerCase() !== 'www.devsnapkit.com') return null;
  url.hostname = 'devsnapkit.com';
  url.protocol = 'https:';
  return url.toString();
}

interface MiddlewareContext {
  request: Request;
  next: () => Promise<Response> | Response;
}

export const onRequest = async (context: MiddlewareContext) => {
  const target = wwwRedirectTarget(context.request.url);
  if (!target) return context.next();
  return Response.redirect(target, 301);
};
