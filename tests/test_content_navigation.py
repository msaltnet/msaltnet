from html.parser import HTMLParser
from pathlib import Path
import json
import re
import unittest
from posts import posts


ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / '_site'
MENU = [('프로젝트', '/projects/'), ('AX Notes', '/ax/'),
        ('감상문', '/reviews/'), ('생각', '/thoughts/'), ('소개', '/about/'), ('검색', '/search/')]
TOPICS = ['/reviews/', '/thoughts/', '/ax/']


class Navigation(HTMLParser):
    def __init__(self, html):
        super().__init__()
        self.in_menu = False
        self.menu = []
        self.links = []
        self.current = None
        self.feed(html)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'nav' and attrs.get('aria-label') == '주요 메뉴':
            self.in_menu = True
        if tag == 'a':
            self.links.append(attrs)
            if self.in_menu:
                self.current = {**attrs, 'text': ''}
                self.menu.append(self.current)

    def handle_data(self, text):
        if self.current is not None:
            self.current['text'] += text.strip()

    def handle_endtag(self, tag):
        if tag == 'a':
            self.current = None
        if tag == 'nav':
            self.in_menu = False


class ContentNavigationTest(unittest.TestCase):
    def page(self, url):
        path = SITE / url.lstrip('/') / 'index.html'
        self.assertTrue(path.is_file(), f'Missing content page: {url}')
        return Navigation(path.read_text(encoding='utf-8'))

    def test_all_pages_offer_the_same_menu_destinations(self):
        for url in ['/', *(url for _, url in MENU), '/article/abstraction/']:
            with self.subTest(url=url):
                page = self.page(url)
                self.assertEqual([(a['text'], a['href']) for a in page.menu], MENU)

    def test_every_article_is_discoverable_in_exactly_one_topic(self):
        discovered = []
        for url in TOPICS:
            page = self.page(url)
            articles = [a['href'] for a in page.links if a.get('href', '').startswith('/article/')]
            self.assertTrue(articles, f'Empty topic: {url}')
            self.assertEqual(len(articles), len(set(articles)))
            discovered.extend(articles)
        expected = [f'/article/{p.slug}/' for p in posts()]
        self.assertCountEqual(discovered, expected)

    def test_selected_topic_remains_active_when_reading_a_post(self):
        page = self.page('/article/abstraction/')
        active = [a for a in page.menu if a.get('aria-current') == 'page']
        self.assertEqual([a['href'] for a in active], ['/ax/'])
        self.assertTrue(any(a.get('href') == '/ax/' and a not in page.menu
                            for a in page.links))

    def test_search_index_covers_only_published_articles(self):
        entry = json.loads((SITE / 'pagefind/pagefind-entry.json').read_text(encoding='utf-8'))
        indexed = sum(language['page_count'] for language in entry['languages'].values())
        self.assertEqual(indexed, len(posts(indexable_only=True)))
        search = (SITE / 'search/index.html').read_text(encoding='utf-8')
        self.assertIn('/pagefind/pagefind-ui.js', search)
        self.assertIn('noindex', search)
        for post in posts():
            article = (SITE / 'article' / post.slug / 'index.html').read_text(encoding='utf-8')
            expected = 0 if post.front.get('noindex') == 'true' else 1
            self.assertEqual(article.count('data-pagefind-body'), expected, post.slug)

    def test_former_ai_development_address_moves_to_ax_notes(self):
        html = (SITE / 'ai-development/index.html').read_text(encoding='utf-8')
        self.assertIn('<meta http-equiv="refresh" content="0; url=/ax/">', html)
        self.assertIn('<link rel="canonical" href="https://msalt.net/ax/">', html)
        self.assertIn('noindex', html)
        self.assertNotIn('https://msalt.net/ai-development/', (SITE / 'sitemap.xml').read_text(encoding='utf-8'))

    def test_ax_notes_series_expand_in_place_newest_first(self):
        html = (SITE / 'ax/index.html').read_text(encoding='utf-8')
        groups = {}
        for post in sorted(posts(), key=lambda post: post.date, reverse=True):
            if post.front.get('category') == 'ax' and post.front.get('series'):
                groups.setdefault(post.front['series'], []).append(post)
        blocks = re.findall(r'<details class="series-group" id="series-([^"]+)">(.*?)</details>', html, re.S)
        self.assertCountEqual([key for key, _ in blocks], groups.keys())
        dates = [groups[key][0].date for key, _ in blocks]
        self.assertEqual(dates, sorted(dates, reverse=True))
        for key, block in blocks:
            self.assertEqual(re.findall(r'href="/article/([^/]+)/"', block),
                             [post.slug for post in groups[key]], key)
        self.assertFalse((SITE / 'series').exists())
        article = (SITE / 'article/nanobot-telegram/index.html').read_text(encoding='utf-8')
        self.assertIn('href="/ax/#series-nanobot"', article)

    def test_each_ax_notes_series_shows_its_cover_image(self):
        html = (SITE / 'ax/index.html').read_text(encoding='utf-8')
        for series_id in ['ax-notes-app', 'dots-and-muse', 'nanobot', 'vibe-coding-workflow']:
            block = html.split(f'<details class="series-group" id="series-{series_id}">', 1)[1]
            summary = block.split('</summary>', 1)[0]
            self.assertIn('class="series-cover"', summary, series_id)
            self.assertIn(f'/assets/img/optimized/ax-series-{series_id}-cover-webp-', summary, series_id)
            self.assertRegex(summary, r'alt="[^"]+"', series_id)

    def test_aftertaste_closes_the_article_body(self):
        article = (SITE / 'article/dots-connected/index.html').read_text(encoding='utf-8')
        body = article.split('<div class="post-content">', 1)[1].split('<nav class="post-actions"', 1)[0]
        self.assertIn('<aside class="aftertaste">', body)


if __name__ == '__main__':
    unittest.main()
