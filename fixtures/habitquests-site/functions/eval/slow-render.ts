export const onRequestGet = async () => {
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="robots" content="noindex, nofollow" />
    <title>HabitQuests Slow Render Fixture</title>
    <meta name="description" content="Instant metadata with a stalled render script to test text-only degraded drafts." />
    <meta property="og:site_name" content="HabitQuests" />
    <meta property="og:title" content="Reliable copy even when assets stall" />
    <script src="/eval/slow-asset"></script>
  </head>
  <body>
    <main>
      <h1>Reliable copy even when assets stall</h1>
      <p>Your browser timeout is handled gracefully without replacing your canvas with a blank image.</p>
    </main>
  </body>
</html>`;
  return new Response(html, {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
};
