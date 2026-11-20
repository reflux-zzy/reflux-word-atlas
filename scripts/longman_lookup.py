"""Read one entry from a local UTF-8 MDict v2 dictionary."""
import io
import json
import re
import struct
import sys
import zlib
from html.parser import HTMLParser
from pathlib import Path

MASK = (1 << 32) - 1
LEFT = (
    (range(16), (11,14,15,12,5,8,7,9,11,13,14,15,6,7,9,8), 0),
    ((7,4,13,1,10,6,15,3,12,0,9,5,2,14,11,8), (7,6,8,13,11,9,7,15,7,12,15,9,11,7,13,12), 0x5a827999),
    ((3,10,14,4,9,15,8,1,2,7,0,6,13,11,5,12), (11,13,6,7,14,9,13,15,14,8,13,6,5,12,7,5), 0x6ed9eba1),
    ((1,9,11,10,0,8,12,4,13,3,7,15,14,5,6,2), (11,12,14,15,14,15,9,8,9,14,5,6,8,6,5,12), 0x8f1bbcdc),
)
RIGHT = (
    ((5,14,7,0,9,2,11,4,13,6,15,8,1,10,3,12), (8,9,9,11,13,15,15,5,7,7,8,11,14,14,12,6), 0x50a28be6),
    ((6,11,3,7,0,13,5,10,14,15,8,12,4,9,1,2), (9,13,15,7,12,8,9,11,7,7,12,7,6,15,13,11), 0x5c4dd124),
    ((15,5,1,3,7,14,6,9,11,8,12,2,10,0,4,13), (9,7,15,11,8,6,6,14,12,13,5,14,13,13,7,5), 0x6d703ef3),
    ((8,6,4,1,3,11,15,0,5,12,2,13,9,7,10,14), (15,5,8,11,14,14,6,14,6,9,12,9,12,5,15,8), 0),
)
FUNCTIONS = (
    lambda x,y,z: x ^ y ^ z,
    lambda x,y,z: (x & y) | (~x & z),
    lambda x,y,z: (x | ~y) ^ z,
    lambda x,y,z: (x & z) | (y & ~z),
)


def index_key(checksum):
    """RIPEMD-128 over the eight-byte MDict v2 index key input."""
    message = checksum + b"\x95\x36\x00\x00"
    words = struct.unpack("<16I", message + b"\x80" + bytes(47) + struct.pack("<Q", 64))
    initial = (0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476)

    def run(rounds, functions):
        a, b, c, d = initial
        for (order, shifts, constant), combine in zip(rounds, functions):
            for word, shift in zip(order, shifts):
                value = (a + combine(b, c, d) + words[word] + constant) & MASK
                a, b, c, d = d, ((value << shift) | (value >> (32 - shift))) & MASK, b, c
        return a, b, c, d

    a, b, c, d = run(LEFT, FUNCTIONS)
    aa, bb, cc, dd = run(RIGHT, FUNCTIONS[::-1])
    sums = (initial[1]+c+dd, initial[2]+d+aa, initial[3]+a+bb, initial[0]+b+cc)
    return struct.pack("<4I", *(value & MASK for value in sums))


def unpack(stream, fmt):
    return struct.unpack(fmt, stream.read(struct.calcsize(fmt)))


def read_block(stream, length, encrypted=False):
    if not 8 <= length <= 8 * 1024 * 1024:
        raise ValueError("Invalid MDict block size")
    header, checksum = unpack(stream, ">II")
    data = stream.read(length - 8)
    if encrypted:
        key = index_key(struct.pack(">I", checksum))
        previous = 0x36
        decoded = bytearray()
        for i, byte in enumerate(data):
            swapped = ((byte >> 4) | (byte << 4)) & 255
            decoded.append(swapped ^ previous ^ (i & 255) ^ key[i % 16])
            previous = byte
        data = decoded
    if header == 0x02000000:
        data = zlib.decompress(data)
    elif header != 0:
        raise ValueError("Unsupported MDict compression")
    if zlib.adler32(data) != checksum:
        raise ValueError("MDict checksum mismatch")
    return data


def normalized(value):
    return re.sub(rb"[^a-z0-9]", b"", value.lower())


def lookup(source, word):
    header_size, = unpack(source, ">I")
    if not 0 < header_size <= 65536:
        raise ValueError("Invalid MDX header")
    header = source.read(header_size).decode("utf-16")
    if 'GeneratedByEngineVersion="2.0"' not in header or 'Encoding="UTF-8"' not in header:
        raise ValueError("Unsupported MDX version or encoding")
    flag = re.search(r'Encrypted="([0-9]+)"', header)
    encryption = int(flag[1]) if flag else 0
    if encryption not in (0, 2):
        raise ValueError("Unsupported MDX encryption")
    source.read(4)
    count, _, _, index_size, keys_size = unpack(source, ">5Q")
    source.read(4)
    index = io.BytesIO(read_block(source, index_size, encryption == 2))
    keys_start = source.tell()
    offset = keys_start
    directories = []
    for _ in range(count):
        unpack(index, ">Q")
        low = index.read(unpack(index, ">H")[0] + 1)[:-1]
        high = index.read(unpack(index, ">H")[0] + 1)[:-1]
        length, _ = unpack(index, ">2Q")
        directories.append((low, high, offset, length))
        offset += length
    if offset != keys_start + keys_size:
        raise ValueError("Inconsistent MDX index")
    target = normalized(word.encode())

    def keys(i):
        _, _, start, length = directories[i]
        source.seek(start)
        block = read_block(source, length)
        pos = 0
        while pos < len(block):
            record, = struct.unpack_from(">Q", block, pos)
            end = block.index(0, pos + 8)
            yield block[pos + 8:end], record
            pos = end + 1

    for i, (low, high, _, _) in enumerate(directories):
        if not normalized(low) <= target <= normalized(high):
            continue
        batch = list(keys(i))
        for slot, (key, start) in enumerate(batch):
            if normalized(key) != target:
                continue
            end = batch[slot+1][1] if slot+1 < len(batch) else (
                next(keys(i+1))[1] if i+1 < len(directories) else None
            )
            source.seek(offset)
            blocks, _, size, _ = unpack(source, ">4Q")
            if size != blocks * 16:
                raise ValueError("Inconsistent MDX record index")
            sizes = [unpack(source, ">2Q") for _ in range(blocks)]
            physical, logical = source.tell(), 0
            output = []
            for length, expanded in sizes:
                if logical + expanded > start:
                    source.seek(physical)
                    block = read_block(source, length)
                    output.append(block[max(start-logical, 0):None if end is None else end-logical])
                    if end is not None and logical + expanded >= end:
                        break
                physical += length
                logical += expanded
            return b"".join(output).decode("utf-8").rstrip("\x00")
    return None


class EntryParser(HTMLParser):
    VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link",
            "meta", "param", "source", "track", "wbr"}

    def __init__(self):
        super().__init__()
        self.stack = []
        self.senses = []
        self.extra = []
        self.illustrations = []
        self.illustration_bytes = 0
        self.labels = {"ipa": [], "usIpa": [], "partsOfSpeech": []}

    def handle_starttag(self, tag, attrs):
        if tag in self.VOID and tag != "img":
            return
        attrs = dict(attrs)
        classes = set((attrs.get("class") or "").lower().split())
        sense = next((item["sense"] for item in reversed(self.stack) if item["sense"]), None)
        if tag == "img":
            if "ldoce-show-image" in classes:
                self.add_illustration(attrs.get("src") or "", sense)
            return
        if "sense" in classes:
            sense = {"definitions": [], "translations": [], "examples": []}
            self.senses.append(sense)
        field = next((label for css, label in (
            ("pron", "ipa"), ("amevarpron", "usIpa"), ("lm5pp_pos", "partsOfSpeech"),
            ("def", "definition"), ("exa", "example"),
        ) if css in classes), None)
        if "english" in classes and any("example" in item["classes"] for item in self.stack):
            field = "example"
        if "cn_txt" in classes and any(item["field"] == "definition" for item in self.stack):
            field = "translation"
        self.stack.append({"tag": tag, "classes": classes, "sense": sense, "field": field, "text": []})

    def add_illustration(self, source, sense):
        # Some PNGs in this edition are labeled as JPEG.
        header, _, encoded = source.partition(",")
        if not header.startswith("data:image/") or not header.endswith(";base64"):
            return
        if encoded.startswith("/9j/"):
            mime = "image/jpeg"
        elif encoded.startswith("iVBORw0KGgo"):
            mime = "image/png"
        else:
            return
        # Leave room for definitions and examples under the server output limit.
        image = f"data:{mime};base64,{encoded}"
        if self.illustration_bytes + len(image) > 3 * 1024 * 1024:
            return
        target = self.illustrations if sense is None else sense.setdefault("illustrations", [])
        if image not in target:
            target.append(image)
            self.illustration_bytes += len(image)

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in self.VOID:
            self.handle_endtag(tag)

    def handle_data(self, text):
        if any(item["tag"] in {"script", "style"} for item in self.stack):
            return
        for i, item in enumerate(self.stack):
            if not item["field"]:
                continue
            if item["field"] == "example" and any(
                node["classes"] & {"cn_txt", "translation", "chinese"} for node in self.stack[i:]
            ):
                continue
            if item["field"] == "definition" and any(
                node["field"] == "translation" for node in self.stack[i + 1:]
            ):
                continue
            item["text"].append(text)

    def handle_endtag(self, tag):
        index = next((i for i in range(len(self.stack) - 1, -1, -1)
                      if self.stack[i]["tag"] == tag), None)
        if index is None:
            return
        closed, self.stack = self.stack[index:], self.stack[:index]
        for item in reversed(closed):
            field = item["field"]
            if not field:
                continue
            text = " ".join("".join(item["text"]).split()).strip(" •$")
            if not text:
                continue
            if field in self.labels:
                target = self.labels[field]
            elif field == "example":
                if not re.search(r"[a-z]", text, re.I):
                    continue
                target = item["sense"]["examples"] if item["sense"] else self.extra
            else:
                sense = item["sense"]
                if sense is None:
                    if not self.senses:
                        self.senses.append({"definitions": [], "translations": [], "examples": []})
                    sense = self.senses[-1]
                is_translation = field == "translation" or re.match(r"[^\w]*[\u3400-\u9fff]", text)
                target = sense["translations" if is_translation else "definitions"]
            if text not in target:
                target.append(text)


def extract(html):
    parser = EntryParser()
    parser.feed(html)
    senses = [sense for sense in parser.senses if sense["definitions"] or sense["translations"]]
    if not senses:
        return None
    return {
        "ipa": ", ".join(parser.labels["ipa"]),
        "usIpa": ", ".join(parser.labels["usIpa"]),
        "partsOfSpeech": parser.labels["partsOfSpeech"],
        "senses": senses,
        "examples": parser.extra,
        "illustrations": parser.illustrations + [
            image for sense in parser.senses if not (sense["definitions"] or sense["translations"])
            for image in sense.get("illustrations", [])
        ],
    }

def main():
    filename = sys.argv[2] if len(sys.argv) > 2 else Path(".local/longman-mdx.txt").read_text(encoding="utf-8-sig").strip()
    with Path(filename).open("rb") as source:
        word = sys.argv[1]
        for _ in range(4):
            entry = lookup(source, word)
            if not entry:
                break
            if not entry.startswith("@@@LINK="):
                print(json.dumps(extract(entry)))
                return
            word = entry.removeprefix("@@@LINK=").strip()
            source.seek(0)
    print("null")


if __name__ == "__main__":
    main()
