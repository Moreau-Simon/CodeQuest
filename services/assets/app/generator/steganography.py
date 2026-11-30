"""T210 [US13] Stéganographie LSB avec Pillow (FR-041, FR-043).

Le fond d'image et l'ordre des pixels porteurs dérivent de la graine : aucun
`random` global. Le message est traité comme une donnée opaque, jamais évaluée.

Format LSB (compatible avec l'outil `stegano-lsb`, que les joueurs peuvent
utiliser) : la charge utile est `"<n>:"` suivi des `n` octets UTF-8 du message,
écrite bit à bit (poids fort d'abord) dans le bit de poids faible des canaux
R, G puis B de chaque pixel visité, complétée par des zéros jusqu'à un multiple
de 3 bits. Implémentation interne : la bibliothèque `stegano` bloquait Pillow
sous une version vulnérable (audit des dépendances du 30/11/2026).
"""

from __future__ import annotations

from collections.abc import Iterator
from io import BytesIO

from PIL import Image

from .seed import Xoshiro128StarStar

MAX_IMAGE_PIXELS = 4_000_000
PREFIX_OVERHEAD_BYTES = 32


class PayloadTooLarge(ValueError):
    """Le message ne tient pas dans l'image (ou dans le QR code)."""


def capacity(width: int, height: int) -> int:
    """Nombre maximal d'octets dissimulables dans une image RGB."""
    return max(0, (width * height * 3) // 8 - PREFIX_OVERHEAD_BYTES)


def _pixel_generator(seed: bytes, size: int) -> Iterator[int]:
    """Ordre de visite pseudo-aléatoire mais reproductible, sans doublon."""
    prng = Xoshiro128StarStar(seed + b"|pixels")
    seen: set[int] = set()
    while len(seen) < size:
        index = prng.next_u32() % size
        if index in seen:
            continue
        seen.add(index)
        yield index
    return


def _payload_bits(message: str) -> str:
    data = message.encode("utf-8")
    payload = f"{len(data)}:".encode("ascii") + data
    bits = "".join(format(byte, "08b") for byte in payload)
    return bits + "0" * ((3 - len(bits) % 3) % 3)


def _hide(carrier: Image.Image, message: str, order: Iterator[int]) -> Image.Image:
    """Écrit la charge utile dans les bits de poids faible des pixels visités."""
    if not message:
        raise ValueError("Message vide")
    image = carrier.convert("RGB") if carrier.mode not in ("RGB", "RGBA") else carrier.copy()
    bits = _payload_bits(message)
    width, height = image.size
    if len(bits) > width * height * 3:
        raise PayloadTooLarge("Message trop long pour l'image")
    pixels = image.load()
    for index in range(0, len(bits), 3):
        position = next(order)
        coordinate = (position % width, position // width)
        pixel = pixels[coordinate]
        channels = [(pixel[channel] & ~1) | int(bits[index + channel]) for channel in range(3)]
        pixels[coordinate] = (*channels, *pixel[3:])
    return image


def _reveal(image: Image.Image, order: Iterator[int]) -> str | None:
    """Relit `"<n>:"` puis les `n` octets du message ; `None` si absent."""
    width, height = image.size
    pixels = image.load()
    collected = bytearray()
    current, count = 0, 0
    limit: int | None = None
    prefix_length = 0
    for _ in range(width * height):
        position = next(order)
        pixel = pixels[(position % width, position // width)]
        for channel in pixel[:3]:
            current = (current << 1) | (channel & 1)
            count += 1
            if count < 8:
                continue
            collected.append(current)
            current, count = 0, 0
            if limit is None:
                if collected[-1] == ord(":"):
                    prefix = bytes(collected[:-1])
                    if not prefix.isdigit():
                        return None
                    limit = int(prefix)
                    prefix_length = len(collected)
                elif not chr(collected[-1]).isdigit() or len(collected) > 12:
                    return None
            if limit is not None and len(collected) - prefix_length == limit:
                try:
                    return bytes(collected[prefix_length:]).decode("utf-8")
                except UnicodeDecodeError:
                    return None
    return None


def _background(width: int, height: int, seed: bytes) -> Image.Image:
    prng = Xoshiro128StarStar(seed + b"|background")
    raw = prng.next_bytes(width * height * 3)
    return Image.frombytes("RGB", (width, height), raw)


def encode(width: int, height: int, image_format: str, seed: bytes, message: str) -> bytes:
    """Cache `message` dans une image déterministe et renvoie les octets encodés."""
    if width * height > MAX_IMAGE_PIXELS:
        raise ValueError("Image trop grande")
    if image_format == "jpeg":
        # La compression JPEG détruit les bits de faible ordre : refuser plutôt
        # que de promettre un message qui ne pourrait pas être retrouvé.
        raise ValueError("La stéganographie exige le format PNG")
    if len(message.encode("utf-8")) > capacity(width, height):
        raise PayloadTooLarge("Message trop long pour l'image")

    carrier = _background(width, height, seed)
    encoded = _hide(carrier, message, _pixel_generator(seed, width * height))
    buffer = BytesIO()
    encoded.save(buffer, format="PNG")
    return buffer.getvalue()


def decode(data: bytes, seed: bytes) -> str | None:
    """Retrouve le message caché, ou `None` si l'image n'en contient pas."""
    try:
        with Image.open(BytesIO(data)) as image:
            image.load()
            width, height = image.size
            return _reveal(image, _pixel_generator(seed, width * height))
    except Exception:  # noqa: BLE001 — une image altérée peut échouer de plusieurs façons
        return None
