const BASE = 'https://zborci.netlify.app';

const PAGES = {
  '/pages/game.html': {
    title:       'Зборци — Дневен македонски збор',
    description: 'Спојувај плочки, откривај го денешниот македонски збор и сподели го резултатот со пријателите. Бесплатно, секој ден.',
    image:       `${BASE}/images/puzzle_tiles.jpg`,
    url:         `${BASE}/pages/game.html`,
  },
  '/pages/vote.html': {
    title:       'Зборци — Гласај за зборот',
    description: 'Гласај за најдобриот нов македонски збор предложен од заедницата.',
    image:       `${BASE}/images/voting_friends.jpg`,
    url:         `${BASE}/pages/vote.html`,
  },
  '/pages/about.html': {
    title:       'За нас — Зборци',
    description: 'Зборци е неформална јазична иницијатива за збогатување на македонскиот јазик.',
    image:       `${BASE}/images/about_team.jpg`,
    url:         `${BASE}/pages/about.html`,
  },
  '/': {
    title:       'Зборци — Нов збор. Секој ден.',
    description: 'Спојувај плочки, откривај го денешниот македонски збор и сподели го резултатот со пријателите. Бесплатно, секој ден.',
    image:       `${BASE}/images/puzzle_tiles.jpg`,
    url:         `${BASE}/`,
  },
};

function ogHtml(meta) {
  return `<!DOCTYPE html>
<html lang="mk">
<head>
  <meta charset="UTF-8">
  <title>${meta.title}</title>
  <meta property="og:title"        content="${meta.title}">
  <meta property="og:description"  content="${meta.description}">
  <meta property="og:type"         content="website">
  <meta property="og:url"          content="${meta.url}">
  <meta property="og:image"        content="${meta.image}">
  <meta property="og:image:type"   content="image/jpeg">
  <meta property="og:site_name"    content="Зборци">
  <meta property="og:locale"       content="mk_MK">
  <meta name="twitter:card"        content="summary_large_image">
  <meta name="twitter:title"       content="${meta.title}">
  <meta name="twitter:description" content="${meta.description}">
  <meta name="twitter:image"       content="${meta.image}">
</head>
<body></body>
</html>`;
}

export default async function handler(request, context) {
  const { pathname } = new URL(request.url);

  // Never intercept static assets — bots fetching og:image must get the actual image
  if (/\.(jpg|jpeg|png|gif|webp|svg|ico|css|js|mjs|woff2?|ttf|eot|map|txt|xml|json)$/i.test(pathname)) {
    return context.next();
  }
  if (pathname.startsWith('/images/') || pathname.startsWith('/css/') || pathname.startsWith('/js/')) {
    return context.next();
  }

  const ua = request.headers.get('user-agent') || '';

  // Only intercept known social/preview bots
  const isSocialBot = /facebookexternalhit|Facebot|Twitterbot|LinkedInBot|WhatsApp|Slackbot|TelegramBot|SkypeUriPreview|GoogleBot/i.test(ua);

  if (!isSocialBot) {
    return context.next(); // Regular visitors: serve files normally
  }

  const meta = PAGES[pathname] || PAGES['/'];

  return new Response(ogHtml(meta), {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}

export const config = { path: '/*' };
