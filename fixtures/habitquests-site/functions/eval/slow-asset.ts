export const onRequestGet = async () => {
  await new Promise(resolve => setTimeout(resolve, 12000));
  return new Response('window.__slowAssetLoaded = true;', {
    status: 200,
    headers: { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store' },
  });
};
