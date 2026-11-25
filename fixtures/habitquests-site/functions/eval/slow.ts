export const onRequestGet = async () => {
  await new Promise(resolve => setTimeout(resolve, 12000));
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex, nofollow"><title>Slow Page | HabitQuests</title></head><body><h1>Slow Quest Endpoint</h1><p>This endpoint intentionally waited 12 seconds.</p></body></html>`,
    { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
  );
};
