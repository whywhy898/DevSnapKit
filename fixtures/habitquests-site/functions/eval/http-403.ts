export const onRequestGet = async () => {
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex, nofollow"><title>403 Forbidden</title></head><body><h1>Access Restricted</h1><p>Authorization required.</p></body></html>`,
    { status: 403, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
  );
};
