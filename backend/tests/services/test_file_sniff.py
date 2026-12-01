from app.services.file_sniff import sniff_content_type

JPEG_BYTES = bytes.fromhex("ffd8ffe000104a46494600010100000100010000")
PNG_BYTES = bytes.fromhex("89504e470d0a1a0a0000000d49484452")
PDF_BYTES = b"%PDF-1.4\n%fake pdf for test"


def test_sniffs_real_jpeg_png_pdf():
    assert sniff_content_type(JPEG_BYTES) == "image/jpeg"
    assert sniff_content_type(PNG_BYTES) == "image/png"
    assert sniff_content_type(PDF_BYTES) == "application/pdf"


def test_sniffs_garbage_as_none():
    assert sniff_content_type(b"just some plain text, not a real image") is None
