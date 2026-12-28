from html.parser import HTMLParser
from pathlib import Path
import unittest

from posts import posts

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "_site"
PROJECT_URLS = {
    "https://github.com/msaltnet/smtm",
    "https://smtm.msalt.net",
    "https://github.com/msaltnet/T.Viewer",
    "https://somenail.msalt.net",
    "https://brunch.co.kr/@msaltnet",
    "https://blog.msalt.net/",
    "https://coding.msalt.net",
    "https://jinju.msalt.net",
}


class Document(HTMLParser):
    def __init__(self, html):
        super().__init__()
        self.links = []
        self.images = []
        self.ids = set()
        self.text = []
        self.meta = []
        self.feed(html)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "a":
            self.links.append(attrs)
        elif tag == "img":
            self.images.append(attrs)
        elif tag == "meta":
            self.meta.append(attrs)
        if attrs.get("id"):
            self.ids.add(attrs["id"])

    def handle_data(self, data):
        value = " ".join(data.split())
        if value:
            self.text.append(value)


class BuiltSiteTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.home = Document((SITE / "index.html").read_text(encoding="utf-8"))
        cls.post = Document(
            (SITE / "article/advice-to-a-young-poet/index.html").read_text(
                encoding="utf-8"
            )
        )

    def test_home_contains_required_sections_and_copy(self):
        text = " ".join(self.home.text)
        self.assertIn("article", self.home.ids)
        self.assertIn("project", self.home.ids)
        self.assertIn("지구별에서 소프트웨어를 만들고", text)
        self.assertIn("젊은 시인에게 주는 충고", text)
        self.assertIn("때때로 검색과 댓글의 성급한 해답 말고", text)

    def test_home_shows_the_latest_fifteen_posts_in_one_list(self):
        html = (SITE / "index.html").read_text(encoding="utf-8")
        section = html.split('id="article"', 1)[1].split("</section>", 1)[0]
        self.assertIn('id="article-title" class="section-kicker">최근 글</h2>', section)
        self.assertEqual(section.count('class="article-list"'), 1)
        article_list = Document(section.split('class="article-list">', 1)[1])
        latest = sorted(posts(), key=lambda post: post.date, reverse=True)[:15]
        self.assertEqual(
            [link["href"] for link in article_list.links],
            [f"/article/{post.slug}/" for post in latest],
        )
        self.assertEqual(len(Document(section).links), len(article_list.links))
        self.assertTrue(any(
            image.get("class") == "article-list-thumbnail"
            for image in article_list.images
        ))

    def test_home_uses_hero_image_for_large_social_preview(self):
        meta_by_property = {
            item["property"]: item.get("content")
            for item in self.home.meta
            if "property" in item
        }
        meta_by_name = {
            item["name"]: item.get("content")
            for item in self.home.meta
            if "name" in item
        }

        expected_image = "https://msalt.net/assets/img/optimized/hero-bg-jpg-social.jpg"
        self.assertEqual(meta_by_property.get("og:image"), expected_image)
        self.assertEqual(meta_by_property.get("twitter:image"), expected_image)
        self.assertEqual(meta_by_name.get("twitter:card"), "summary_large_image")

    def test_article_archive_shows_thumbnails_beside_posts_with_images(self):
        archive = (SITE / "ax/index.html").read_text(encoding="utf-8")
        for slug, expected in (
            ("app-crew-shoulder-to-shoulder", "ax-app-crew-shoulder-to-shoulder-png"),
            ("free-cloud-compute-for-agents", None),
        ):
            with self.subTest(slug=slug):
                _, separator, tail = archive.partition(f'href="/article/{slug}/"')
                self.assertTrue(separator, f"Missing archive link for {slug}")
                row = tail.split("</a>", 1)[0]
                images = Document(row).images
                if expected is None:
                    self.assertEqual(images, [])
                else:
                    self.assertEqual(len(images), 1)
                    self.assertIn(expected, images[0]["src"])
                    self.assertIn("alt", images[0])
                    self.assertFalse(images[0]["alt"])
                    self.assertEqual(images[0]["loading"], "lazy")

    def test_project_links_are_preserved_and_safe(self):
        external = {link.get("href"): link for link in self.home.links}
        self.assertTrue(PROJECT_URLS.issubset(external))
        for url in PROJECT_URLS:
            self.assertEqual(external[url].get("target"), "_blank")
            self.assertEqual(
                set(external[url].get("rel", "").split()),
                {"noopener", "noreferrer"},
            )

    def test_profile_points_to_the_nanobot_series_in_both_languages(self):
        profile = (ROOT / "README.md").read_text(encoding="utf-8")
        self.assertNotIn("nanobot.msalt.net", profile)
        self.assertEqual(profile.count("(https://msalt.net/ax/#series-nanobot)"), 2)
        ax = Document((SITE / "ax/index.html").read_text(encoding="utf-8"))
        self.assertIn("series-nanobot", ax.ids)

    def test_somenail_links_on_home_and_projects(self):
        story = "/article/somenail-thumbnail-web-app/"
        self.assertTrue((SITE / story.strip("/") / "index.html").is_file())
        projects = Document((SITE / "projects/index.html").read_text(encoding="utf-8"))
        for page in (self.home, projects):
            links = {link.get("aria-label"): link for link in page.links}
            self.assertIn("https://somenail.msalt.net", [link.get("href") for link in page.links])
            self.assertEqual(links["Somenail 제작기 읽기"]["href"], story)
            code = links["Somenail 코드 보기"]
            self.assertEqual(code["href"], "https://github.com/msaltnet/somenail")
            self.assertEqual(set(code["rel"].split()), {"noopener", "noreferrer"})

    def test_images_have_alternative_text(self):
        project_images = [
            image
            for image in self.home.images
            if "project-card-image" in image.get("class", "")
        ]
        self.assertEqual(len(project_images), 8)
        self.assertTrue(all(image.get("alt", "").strip() for image in project_images))

    def test_first_article_contains_poem_and_personal_note(self):
        text = " ".join(self.post.text)
        self.assertIn("마음속의 풀리지 않는 모든 문제들에 대해", text)
        self.assertIn("라이너 마리아 릴케", text)
        self.assertIn("온전히 내 자신의 해답이 필요하다.", text)

    def test_new_site_has_no_template_dependencies_or_credit(self):
        html = (SITE / "index.html").read_text(encoding="utf-8")
        self.assertNotIn("BootstrapMade", html)
        self.assertNotIn("assets/vendor/", html)
        self.assertNotIn("bootstrap", html.lower())

    def test_korean_fonts_are_served_locally(self):
        html = (SITE / "index.html").read_text(encoding="utf-8")
        css = (SITE / "assets/css/fonts.css").read_text(encoding="utf-8")
        self.assertNotIn("fonts.googleapis.com", html)
        self.assertIn('@font-face', css)
        self.assertIn('url("../fonts/subsets/ibm-plex-sans-kr-400-0.woff2")', css)
        self.assertIn('url("../fonts/subsets/noto-serif-kr-400-0.woff2")', css)

    def test_development_files_and_legacy_vendor_assets_are_not_deployed(self):
        excluded_paths = [
            "Gemfile",
            "Gemfile.lock",
            "README.md",
            "Development.md",
            "assets/vendor",
            "package.json",
            "package-lock.json",
            "playwright.config.mjs",
            "test-results",
            "tests",
            "webp.py",
        ]
        for relative_path in excluded_paths:
            self.assertFalse(
                (SITE / relative_path).exists(),
                f"{relative_path} must not be included in the deployed site",
            )


if __name__ == "__main__":
    unittest.main()
