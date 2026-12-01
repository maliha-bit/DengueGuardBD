"""Real file-type detection by content (magic bytes), never by trusting the client's
declared Content-Type or the filename extension. Covers exactly the three report file
types this app accepts — not a general-purpose sniffer.
"""

ALLOWED_CONTENT_TYPES = frozenset({"image/jpeg", "image/png", "application/pdf"})
MAX_REPORT_BYTES = 10 * 1024 * 1024


def sniff_content_type(data: bytes) -> str | None:
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"%PDF"):
        return "application/pdf"
    return None
