import json

import httpx
import pytest

from app.services.job_page import PageRefused, PageUnreadable, fetch_page, job_from_html, page_text

POSTING = {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    "title": "Junior Backend Developer",
    "hiringOrganization": {"@type": "Organization", "name": "Kedai Data Sdn Bhd"},
    "jobLocation": {"@type": "Place", "address": {"addressLocality": "Kuala Lumpur", "addressCountry": "Malaysia"}},
    "description": "<p>Build APIs with <b>Python</b>.</p><ul><li>FastAPI</li><li>PostgreSQL</li></ul>",
}


def page_with(data) -> str:
    return f'<html><head><script type="application/ld+json">{json.dumps(data)}</script></head><body>Hi</body></html>'


def test_job_from_html_reads_a_job_posting():
    fields = job_from_html(page_with(POSTING), "https://careers.example.com/jobs/1")
    assert fields is not None
    assert fields.title == "Junior Backend Developer"
    assert fields.company == "Kedai Data Sdn Bhd"
    assert fields.location == "Kuala Lumpur, Malaysia"
    assert fields.url == "https://careers.example.com/jobs/1"
    assert fields.description.splitlines() == ["Build APIs with Python.", "FastAPI", "PostgreSQL"]


def test_job_from_html_finds_a_posting_inside_a_graph_or_a_list():
    in_graph = {"@context": "https://schema.org", "@graph": [{"@type": "WebPage"}, POSTING]}
    assert job_from_html(page_with(in_graph), "https://a.example").title == "Junior Backend Developer"
    in_list = [{"@type": "BreadcrumbList"}, POSTING]
    assert job_from_html(page_with(in_list), "https://a.example").company == "Kedai Data Sdn Bhd"


def test_job_from_html_without_a_posting_returns_none():
    assert job_from_html(page_with({"@type": "Organization", "name": "Acme"}), "https://a.example") is None
    assert job_from_html("<html><body><script type='application/ld+json'>{not json</script></body></html>", "https://a.example") is None
    assert job_from_html("<html><body>No data</body></html>", "https://a.example") is None


def test_page_text_drops_scripts_menus_and_footers():
    html = (
        "<html><head><style>p{}</style><script>var x = 1;</script></head><body>"
        "<header>Site header</header><nav>Jobs | Companies</nav>"
        "<main><h1>QA Engineer</h1><p>Test web apps.</p></main>"
        "<footer>Copyright</footer></body></html>"
    )
    text = page_text(html)
    assert text.splitlines() == ["QA Engineer", "Test web apps."]


def public_resolver(host: str, port: int) -> list[str]:
    return {"careers.example.com": ["93.184.216.34"], "localhost": ["127.0.0.1"]}.get(host, ["93.184.216.34"])


class OneChunk(httpx.SyncByteStream):
    """A body that arrives over the wire, as from a real server, not one httpx has already read."""

    def __init__(self, data: bytes) -> None:
        self.data = data

    def __iter__(self):
        yield self.data


def html_transport(handler):
    def streamed(request: httpx.Request) -> httpx.Response:
        response = handler(request)
        if not isinstance(response.stream, httpx.ByteStream):
            return response
        return httpx.Response(response.status_code, headers=response.headers, stream=OneChunk(response.content))

    return httpx.MockTransport(streamed)


def ok_page(request: httpx.Request) -> httpx.Response:
    return httpx.Response(200, headers={"content-type": "text/html; charset=utf-8"}, text="<html>Job</html>")


def test_fetch_page_connects_to_the_checked_address_with_the_real_host_name():
    seen = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return ok_page(request)

    page = fetch_page("https://careers.example.com/jobs/1", resolve=public_resolver, transport=html_transport(handler))
    assert page.html == "<html>Job</html>"
    assert page.url == "https://careers.example.com/jobs/1"
    assert seen[0].url.host == "93.184.216.34"
    assert seen[0].headers["host"] == "careers.example.com"
    assert seen[0].extensions["sni_hostname"] == "careers.example.com"


@pytest.mark.parametrize(
    "url",
    [
        "http://localhost/jobs",
        "http://127.0.0.1/jobs",
        "http://10.0.0.5/jobs",
        "http://169.254.169.254/latest/meta-data",
        "http://[::1]/jobs",
        "http://[::ffff:127.0.0.1]/jobs",
    ],
)
def test_fetch_page_refuses_private_addresses(url):
    with pytest.raises(PageRefused):
        fetch_page(url, resolve=public_resolver, transport=html_transport(ok_page))


@pytest.mark.parametrize(
    "url",
    ["ftp://careers.example.com/jobs", "http://user:pw@careers.example.com/jobs", "http://careers.example.com:8080/jobs", "careers.example.com/jobs"],
)
def test_fetch_page_refuses_other_schemes_ports_and_credentials(url):
    with pytest.raises(PageUnreadable):
        fetch_page(url, resolve=public_resolver, transport=html_transport(ok_page))


def test_fetch_page_checks_every_redirect():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(302, headers={"location": "http://127.0.0.1/admin"})

    with pytest.raises(PageRefused):
        fetch_page("https://careers.example.com/jobs/1", resolve=public_resolver, transport=html_transport(handler))


def test_fetch_page_follows_a_public_redirect():
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/old":
            return httpx.Response(301, headers={"location": "/new"})
        return ok_page(request)

    page = fetch_page("https://careers.example.com/old", resolve=public_resolver, transport=html_transport(handler))
    assert page.url == "https://careers.example.com/new"


@pytest.mark.parametrize(
    "response",
    [
        httpx.Response(403, headers={"content-type": "text/html"}, text="Forbidden"),
        httpx.Response(200, headers={"content-type": "application/pdf"}, content=b"%PDF"),
    ],
)
def test_fetch_page_needs_a_200_html_page(response):
    with pytest.raises(PageUnreadable):
        fetch_page("https://careers.example.com/jobs/1", resolve=public_resolver, transport=html_transport(lambda request: response))


def test_fetch_page_turns_network_errors_into_unreadable():
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectTimeout("timed out")

    with pytest.raises(PageUnreadable):
        fetch_page("https://careers.example.com/jobs/1", resolve=public_resolver, transport=html_transport(handler))


def test_fetch_page_stops_after_three_redirects():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(302, headers={"location": f"/hop{len(request.url.path)}"})

    with pytest.raises(PageUnreadable):
        fetch_page("https://careers.example.com/start", resolve=public_resolver, transport=html_transport(handler))


class SteppingClock:
    """A clock that moves on one second each time it is read, so a slow page needs no real wait."""

    def __init__(self) -> None:
        self.now = 0.0

    def monotonic(self) -> float:
        self.now += 1.0
        return self.now


class TrickleStream(httpx.SyncByteStream):
    """A page body that keeps coming in small pieces, like a server sending a byte every few seconds."""

    def __iter__(self):
        for _ in range(10_000):
            yield b"<p>x</p>"


def test_a_page_that_keeps_trickling_in_is_given_up(monkeypatch):  # Final review, Important 1
    import app.services.job_page as job_page

    monkeypatch.setattr(job_page, "time", SteppingClock(), raising=False)

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, headers={"content-type": "text/html"}, stream=TrickleStream())

    with pytest.raises(PageUnreadable):
        fetch_page("https://careers.example.com/jobs/1", resolve=public_resolver, transport=html_transport(handler))


def test_a_gzip_bomb_is_unpacked_only_as_far_as_the_size_cap(monkeypatch):  # Final review, Important 2
    import tracemalloc
    import zlib

    packer = zlib.compressobj(9, zlib.DEFLATED, 31)  # gzip framing
    megabyte = b"\0" * 1_000_000
    bomb = b"".join(packer.compress(megabyte) for _ in range(100)) + packer.flush()  # 100 MB in about 100 KB

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, headers={"content-type": "text/html", "content-encoding": "gzip"}, stream=OneChunk(bomb))

    tracemalloc.start()
    try:
        page = fetch_page("https://careers.example.com/jobs/1", resolve=public_resolver, transport=html_transport(handler))
        peak = tracemalloc.get_traced_memory()[1]
    finally:
        tracemalloc.stop()
    assert len(page.html) <= 2_000_000
    assert peak < 16_000_000, f"peak {peak:,} bytes"
