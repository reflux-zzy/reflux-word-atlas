"""Generate the offline word-form table with lemminflect==0.2.3."""

import json
from pathlib import Path

from lemminflect import getAllInflections, getInflection


ROOT = Path(__file__).resolve().parents[2]
TAGS = ("NNS", "VBZ", "VBP", "VBG", "VBD", "VBN", "JJR", "JJS", "RBR", "RBS")


def main():
    index = json.loads((ROOT / "public/atlas/index.json").read_text(encoding="utf-8"))
    words = sorted({row[1].lower() for row in index["words"]})
    table = {}
    for word in words:
        inflections = getAllInflections(word)
        if "VBD" in inflections and "VBN" not in inflections:
            inflections["VBN"] = getInflection(word, "VBN", inflect_oov=False)
        # The source also lists mass nouns under NNS with the original spelling.
        # Show distinct plural forms here. Identical past forms still matter.
        for tag in ("NNS", "VBP"):
            inflections[tag] = tuple(form for form in inflections.get(tag, ()) if form != word)
        forms = {tag: inflections[tag] for tag in TAGS if inflections.get(tag)}
        if forms:
            table[word] = forms

    output = ROOT / "src/local/ngsl/english-inflections.json"
    lines = [json.dumps(word, ensure_ascii=False) + ": " + json.dumps(forms, ensure_ascii=False)
             for word, forms in table.items()]
    output.write_text("{\n" + ",\n".join(lines) + "\n}\n", encoding="utf-8")
    print(f"Wrote labeled inflections for {len(table)} of {len(words)} headwords.")


if __name__ == "__main__":
    main()
