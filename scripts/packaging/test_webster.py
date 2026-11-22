import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from webster_lookup import extract

class WebsterTests(unittest.TestCase):
    def test_definition_examples_and_relations_are_separate(self):
        result = extract('<span class="xsx"><span class="ltr">to move gently</span><span class="zz0"><q>a breeze moved</q></span><div><b>synonyms</b><div>drift, float</div></div></span>')
        self.assertEqual(result['senses'][0]['definitions'], ['to move gently'])
        self.assertEqual(result['senses'][0]['examples'], ['a breeze moved'])
        self.assertEqual(result['senses'][0]['notes'], ['synonyms\ndrift, float'])
    def test_block_boundaries_and_individual_examples(self):
        result = extract('<span class="xsx">meaning</span><div class="ihb"><h2>Related words</h2><dl><dt>Synonyms:</dt><dd>word</dd></dl></div><div class="jwt"><div><q>First sentence.</q></div><div><q>Second sentence.</q></div></div>')
        self.assertEqual(result['examples'], ['First sentence.', 'Second sentence.'])
        self.assertIn('Related words\nSynonyms:\nword', result['sections'][0]['text'])
    def test_unknown_markup_does_not_invent_a_definition(self):
        self.assertIsNone(extract('<script>secret()</script><div>unrecognized entry</div>'))
