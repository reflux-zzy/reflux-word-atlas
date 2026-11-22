"""Normalize the local 2015 Collegiate Dictionary/Thesaurus HTML as plain data."""
import json, sys, re
from html.parser import HTMLParser
from pathlib import Path
from longman_lookup import lookup

class Node:
    def __init__(self, tag='', attrs=()):
        self.tag, self.attrs, self.children = tag, dict(attrs), []
    def text(self):
        block = {'div','p','q','dt','dd','li','h2','h3','br'}
        parts = []
        for child in self.children:
            if isinstance(child, Node):
                text = child.text()
                parts.append(('\n' + text + '\n') if child.tag in block else text)
            else: parts.append(child)
        text = '\n'.join(' '.join(line.split()) for line in ''.join(parts).splitlines() if line.strip())
        return re.sub(r'(?<!\n)(Synonyms:|Related Words:|Near Antonyms:|Antonyms:|First Known Use:)', r'\n\1', text).strip()
    def walk(self):
        yield self
        for child in self.children:
            if isinstance(child, Node): yield from child.walk()

class Tree(HTMLParser):
    def __init__(self):
        super().__init__(); self.root=Node(); self.stack=[self.root]
    def handle_starttag(self, tag, attrs):
        node=Node(tag,attrs); self.stack[-1].children.append(node)
        if tag not in {'img','br','link','meta','hr','input','source'}: self.stack.append(node)
    def handle_endtag(self, tag):
        for i in range(len(self.stack)-1,0,-1):
            if self.stack[i].tag==tag: del self.stack[i:]; break
    def handle_data(self,data):
        if self.stack[-1].tag not in {'script','style'}: self.stack[-1].children.append(data)

def extract(html):
    tree=Tree(); tree.feed(html)
    nodes=list(tree.root.walk())
    def has(n,c): return c in n.attrs.get('class','').split()
    def texts(c): return list(dict.fromkeys(n.text() for n in nodes if has(n,c) and n.text()))
    definitions=[]
    senses=[]
    for node in nodes:
        if not has(node,'xsx'): continue
        # A thesaurus definition may wrap its examples and association lists.
        def definition(n):
            return ''.join(definition(c) if isinstance(c,Node) else c for c in n.children if not isinstance(c,Node) or c.tag not in {'div','dl','q'} and not has(c,'zz0'))
        text=' '.join(definition(node).split()).strip()
        if text and text not in definitions:
            definitions.append(text)
            examples=list(dict.fromkeys(n.text() for n in node.walk() if n.tag=='q' and n.text()))
            senses.append({'definitions':[text],'translations':[],'examples':examples,'notes':[c.text() for c in node.children if isinstance(c,Node) and c.tag=='div' and c.text()]})
    if not definitions: return None
    sections=[]
    for cls,label in [('oxl','词源'),('rmr','押韵词'),('ihb','相关词与同反义词')]:
        values=texts(cls)
        if values: sections.append({'label':label,'text':'\n'.join(values)[:16000]})
    return {'ipa':'','usIpa':', '.join(texts('byp')),'partsOfSpeech':texts('eyx'),
            'senses':senses,
            'examples':list(dict.fromkeys(q.text() for n in nodes if has(n,'jwt') for q in n.walk() if q.tag=='q' and q.text())),'sections':sections}

if __name__=='__main__':
    word=sys.argv[1]
    with Path(sys.argv[2]).open('rb') as source:
        for _ in range(4):
            html=lookup(source,word)
            if not html: break
            if not html.startswith('@@@LINK='):
                print(json.dumps(extract(html))); break
            word=html.removeprefix('@@@LINK=').strip(); source.seek(0)
        else: html=None
        if not html: print('null')
