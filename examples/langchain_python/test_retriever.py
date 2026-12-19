import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from langchain_core.callbacks import BaseCallbackHandler
from langchain_core.documents import Document
from langchain_core.runnables import RunnableLambda
from langsmith import tracing_context

from knolo_retriever import KnoloRetriever
from smoke import DEMO, demo_retriever, references


class Capture(BaseCallbackHandler):
    def __init__(self):
        self.events = []

    def on_retriever_start(self, serialized, query, **kwargs):
        self.events.append(("start", query))

    def on_retriever_end(self, documents, **kwargs):
        self.events.append(("end", [doc.id for doc in documents]))


class RetrieverTests(unittest.TestCase):
    def setUp(self):
        self.enterContext(tracing_context(enabled=False))

    def test_langchain_pipeline_and_callbacks(self):
        retriever = demo_retriever()
        capture = Capture()
        chain = retriever | RunnableLambda(references)
        refs = chain.invoke("annual enterprise", config={"callbacks": [capture]})
        self.assertEqual(len(refs), 1)
        self.assertEqual(refs[0]["source"], "refunds.md")
        self.assertEqual(refs[0]["kind"], "chunk")
        self.assertEqual(refs[0]["stateRoot"], retriever.state_root)
        self.assertEqual(refs[0]["byteSha256"], retriever.byte_sha256)
        self.assertEqual(
            capture.events,
            [("start", "annual enterprise"), ("end", [refs[0]["objectId"]])],
        )
        [doc] = retriever.invoke("annual enterprise")
        self.assertIsInstance(doc, Document)
        self.assertEqual(doc.id, refs[0]["objectId"])
        self.assertEqual(
            doc.page_content, (DEMO / "docs/refunds.md").read_text("utf-8")
        )

    def test_distinct_queries_can_retrieve_the_same_document(self):
        first, second = demo_retriever().batch(["annual enterprise", "monthly plans"])
        self.assertEqual(first[0].id, second[0].id)
        for key in ["planRoot", "resultRoot"]:
            self.assertNotEqual(first[0].metadata[key], second[0].metadata[key])

    def test_blank_no_match_and_literal_questions(self):
        retriever = demo_retriever()
        for query in ["", " \t\n", "absent_topic", "From where", 'a "quote"', r"a\b"]:
            with self.subTest(query=query):
                self.assertEqual(retriever.invoke(query), [])

    def test_limit_and_order(self):
        docs = demo_retriever().invoke("a")
        self.assertEqual(
            [d.metadata["source"] for d in docs], ["overview.md", "refunds.md"]
        )
        [limited] = demo_retriever(top_k=1).invoke("a")
        self.assertEqual(limited.id, docs[0].id)
        self.assertNotEqual(limited.metadata["planRoot"], docs[0].metadata["planRoot"])
        for invalid in [True, "1", 0, 1.5, 1001]:
            with self.subTest(top_k=invalid), self.assertRaises(ValueError):
                demo_retriever(top_k=invalid)

    def test_snapshot_does_not_follow_a_replaced_file(self):
        pins = json.loads((DEMO / "pins.json").read_text("utf-8"))
        with TemporaryDirectory() as directory:
            path = Path(directory) / "offline copy.v5"
            path.write_bytes((DEMO / "demo.v5").read_bytes())
            args = dict(image_path=path, byte_sha256=pins["sha256"])
            with self.assertRaisesRegex(ValueError, "state root mismatch"):
                KnoloRetriever(**args, state_root="sha256-" + "0" * 64)
            retriever = KnoloRetriever(**args, state_root=pins["stateRoot"])
            [doc] = retriever.invoke("refunds")
            path.write_bytes(b"replacement")
            doc.metadata["source"] = "edited"
            [again] = retriever.invoke("refunds")
            self.assertEqual(again.metadata["source"], "refunds.md")
            self.assertNotIn(str(path), repr(retriever))
            with self.assertRaisesRegex(ValueError, "SHA-256 mismatch"):
                KnoloRetriever(**args, state_root=pins["stateRoot"])


class AsyncRetrieverTests(unittest.IsolatedAsyncioTestCase):
    async def test_concurrent_queries_keep_their_own_references(self):
        with tracing_context(enabled=False):
            retriever = demo_retriever()
            queries = ["refunds", "receipt", "no_such_topic", "refunds"]
            expected = [retriever.invoke(query) for query in queries]
            self.assertEqual(await retriever.abatch(queries), expected)
            self.assertEqual(await retriever.ainvoke(queries[0]), expected[0])
