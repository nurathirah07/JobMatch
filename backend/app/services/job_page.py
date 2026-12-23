"""Read one job page from a link the user pasted (M3 Task 12).

The server fetches a URL chosen by the user, so every hop is checked before it is opened: only
http and https on their default ports, no user name or password in the link, and only public
addresses. The request then goes to the address that was checked, with the real host name in the
Host header and in TLS SNI, so a second DNS answer cannot swap in a private address.
"""

import ipaddress
import json
import socket
import time
import zlib
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from urllib.parse import urljoin, urlsplit, urlunsplit

import httpx
import lxml.html
from lxml import etree

from app.services.job_extract import JobFields

Resolver = Callable[[str, int], list[str]]

TIMEOUT_SECONDS = 10.0  # for each connect and each read
TOTAL_SECONDS = 20.0  # for the whole fetch, redirects included: a page that trickles in is given up
UNPACK_STEP = 65_536
MAX_BYTES = 2_000_000
MAX_REDIRECTS = 3
MAX_PAGE_TEXT = 50_000
DEFAULT_PORTS = {"http": 80, "https": 443}
REDIRECTS = {301, 302, 303, 307, 308}
USER_AGENT = "JobMatch/1.0 (reads one job post a user asked for)"

# Tags whose text is site furniture, not the job post.
DROPPED_TAGS = ["script", "style", "noscript", "template", "svg", "nav", "header", "footer"]
# Tags that end a line when their text is read out.
BLOCK_TAGS = {
    "address", "article", "aside", "blockquote", "br", "dd", "div", "dl", "dt", "h1", "h2", "h3", "h4",
    "h5", "h6", "hr", "li", "main", "ol", "p", "pre", "section", "table", "tr", "ul",
}


class PageRefused(Exception):
    """The link points to an address JobMatch will not open."""


class PageUnreadable(Exception):
    """The page could not be fetched, or it is not an HTML page."""


@dataclass
class FetchedPage:
    url: str
    html: str


def system_resolver(host: str, port: int) -> list[str]:
    try:
        infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except socket.gaierror as error:
        raise PageUnreadable from error
    return [str(info[4][0]) for info in infos]


def _is_public(address: str) -> bool:
    ip = ipaddress.ip_address(address.split("%", 1)[0])
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        ip = ip.ipv4_mapped
    return ip.is_global and not ip.is_multicast


def _checked_address(host: str, port: int, resolve: Resolver) -> str:
    try:
        addresses = [str(ipaddress.ip_address(host))]
    except ValueError:
        addresses = resolve(host, port)
    if not addresses:
        raise PageUnreadable
    if not all(_is_public(address) for address in addresses):
        raise PageRefused
    return addresses[0]


def fetch_page(
    url: str,
    *,
    resolve: Resolver = system_resolver,
    transport: httpx.BaseTransport | None = None,
) -> FetchedPage:
    current = url
    deadline = time.monotonic() + TOTAL_SECONDS
    try:
        with httpx.Client(transport=transport, timeout=TIMEOUT_SECONDS, follow_redirects=False, trust_env=False) as client:
            for _ in range(MAX_REDIRECTS + 1):
                parts = urlsplit(current)
                if parts.scheme not in DEFAULT_PORTS or not parts.hostname or parts.username or parts.password:
                    raise PageUnreadable
                if parts.port not in (None, DEFAULT_PORTS[parts.scheme]):
                    raise PageUnreadable
                host = parts.hostname
                address = _checked_address(host, DEFAULT_PORTS[parts.scheme], resolve)
                netloc = f"[{address}]" if ":" in address else address
                target = urlunsplit((parts.scheme, netloc, parts.path or "/", parts.query, ""))
                extensions = {"sni_hostname": host} if parts.scheme == "https" else {}
                headers = {
                    "Host": host,
                    "User-Agent": USER_AGENT,
                    "Accept": "text/html,application/xhtml+xml",
                    "Accept-Encoding": "identity",
                }
                with client.stream("GET", target, headers=headers, extensions=extensions) as response:
                    if response.status_code in REDIRECTS:
                        location = response.headers.get("location")
                        if not location:
                            raise PageUnreadable
                        current = urljoin(current, location)
                        continue
                    if response.status_code != 200 or "html" not in response.headers.get("content-type", ""):
                        raise PageUnreadable
                    body = bytearray()
                    for chunk in _unpacked(response.iter_raw(), response.headers.get("content-encoding", "")):
                        body.extend(chunk)
                        if len(body) >= MAX_BYTES:
                            break
                        if time.monotonic() > deadline:
                            raise PageUnreadable
                    html = bytes(body[:MAX_BYTES]).decode(response.encoding or "utf-8", errors="replace")
                    return FetchedPage(url=current, html=html)
    except (httpx.HTTPError, zlib.error) as error:
        raise PageUnreadable from error
    raise PageUnreadable


def _unpacked(raw: Iterator[bytes], encoding: str) -> Iterator[bytes]:
    """The body unpacked a step at a time, so a small gzip cannot grow past the size cap in memory."""
    encoding = encoding.strip().lower()
    if encoding in ("", "identity"):
        yield from raw
        return
    if encoding not in ("gzip", "x-gzip", "deflate"):
        raise PageUnreadable
    unpacker = zlib.decompressobj(zlib.MAX_WBITS | 32)  # gzip or zlib framing
    for chunk in raw:
        data = chunk
        while data:
            piece = unpacker.decompress(data, UNPACK_STEP)
            if piece:
                yield piece
            data = unpacker.unconsumed_tail


def get_page_fetcher() -> Callable[[str], FetchedPage]:
    """FastAPI dependency, so tests can swap in pages without a network."""
    return fetch_page


def _readable_text(element: lxml.html.HtmlElement) -> str:
    """The element's text, one line per block, with spaces tidied."""
    for node in element.iter():
        if isinstance(node.tag, str) and node.tag in BLOCK_TAGS:
            node.tail = "\n" + (node.tail or "")
    lines = (" ".join(line.split()) for line in element.text_content().splitlines())
    return "\n".join(line for line in lines if line)


def _parse(html: str) -> lxml.html.HtmlElement | None:
    try:
        return lxml.html.fromstring(html)
    except (etree.ParserError, ValueError):
        return None


def page_text(html: str) -> str:
    """The page's visible text without scripts, menus, headers and footers, cut to 50,000 characters."""
    root = _parse(html)
    if root is None:
        return ""
    for element in root.xpath("//" + " | //".join(DROPPED_TAGS)):
        element.drop_tree()
    return _readable_text(root)[:MAX_PAGE_TEXT]


def _postings(data: object) -> Iterator[dict]:
    if isinstance(data, list):
        for item in data:
            yield from _postings(item)
    elif isinstance(data, dict):
        kind = data.get("@type")
        if kind == "JobPosting" or (isinstance(kind, list) and "JobPosting" in kind):
            yield data
        yield from _postings(data.get("@graph", []))


def _text(value: object) -> str:
    if isinstance(value, dict):
        value = value.get("name", "")
    return " ".join(str(value).split()) if isinstance(value, str | int | float) else ""


def _location(value: object) -> str:
    places = value if isinstance(value, list) else [value]
    parts: list[str] = []
    for place in places:
        address = place.get("address", {}) if isinstance(place, dict) else {}
        if isinstance(address, str):
            candidates = [address]
        elif isinstance(address, dict):
            candidates = [_text(address.get(key)) for key in ("addressLocality", "addressRegion", "addressCountry")]
        else:
            candidates = []
        for part in candidates:
            if part and part not in parts:
                parts.append(part)
    return ", ".join(parts)


def _description(value: object) -> str:
    if not isinstance(value, str) or not value.strip():
        return ""
    try:
        fragment = lxml.html.fragment_fromstring(value, create_parent="div")
    except (etree.ParserError, ValueError):
        return " ".join(value.split())
    return _readable_text(fragment)


def job_from_html(html: str, url: str) -> JobFields | None:
    """Fields from the page's schema.org JobPosting data, or None when it has none."""
    root = _parse(html)
    if root is None:
        return None
    for script in root.xpath('//script[@type="application/ld+json"]'):
        try:
            data = json.loads(script.text or "")
        except ValueError:
            continue
        for posting in _postings(data):
            fields = JobFields(
                title=_text(posting.get("title")),
                company=_text(posting.get("hiringOrganization")),
                location=_location(posting.get("jobLocation")),
                url=_text(posting.get("url")) or url,
                description=_description(posting.get("description")),
            )
            if fields.title or fields.description:
                return fields
    return None
