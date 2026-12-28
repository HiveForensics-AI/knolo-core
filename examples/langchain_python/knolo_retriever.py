"""Read a trusted, public Knolo V5 image as a LangChain retriever."""

from __future__ import annotations

from hashlib import sha256
from pathlib import Path
from typing import Any

from knolo import (
    KnowledgeImageV5,
    KnowledgeObjectV5,
    KnowledgeQueryResultV5,
    mount_knowledge_image_v5,
    query_knowledge_image_v5,
)
from langchain_core.callbacks import CallbackManagerForRetrieverRun
from langchain_core.documents import Document
from langchain_core.retrievers import BaseRetriever
from pydantic import ConfigDict, Field, PrivateAttr


class KnoloRetriever(BaseRetriever):
    """One instance holds one verified snapshot. Construct another to change pins."""

    model_config = ConfigDict(frozen=True, extra="forbid")
    image_path: Path = Field(exclude=True, repr=False)
    byte_sha256: str
    state_root: str
    top_k: int = Field(default=5, strict=True, ge=1, le=1000)

    _image: KnowledgeImageV5 = PrivateAttr()
    _objects: dict[str, KnowledgeObjectV5] = PrivateAttr()

    def model_post_init(self, context: Any) -> None:
        data = self.image_path.read_bytes()
        if sha256(data).hexdigest() != self.byte_sha256:
            raise ValueError("Knolo image SHA-256 mismatch")
        image = mount_knowledge_image_v5(data)
        if image.state_root != self.state_root:
            raise ValueError("Knolo image state root mismatch")
        self._image = image
        self._objects = {obj.id: obj for obj in image.objects}

    def _get_relevant_documents(
        self, query: str, *, run_manager: CallbackManagerForRetrieverRun
    ) -> list[Document]:
        if not query.strip():
            return []

        # Keep even questions beginning with "From ..." inside one EQL literal.
        literal = query.replace("\\", "\\\\").replace('"', '\\"')
        result = query_knowledge_image_v5(
            self._image, f'FROM chunk SEARCH "{literal}" LIMIT {self.top_k}'
        )
        if not isinstance(result, KnowledgeQueryResultV5):
            raise TypeError("Expected a Knolo V5 query result")

        docs = []
        for hit in result.hits:
            obj = self._objects[hit.object_id]
            source = obj.meta.get("source") or obj.meta.get("path")
            docs.append(
                Document(
                    id=obj.id,
                    page_content=obj.bytes.decode("utf-8"),
                    metadata={
                        "source": source if isinstance(source, str) else None,
                        "kind": hit.kind,
                        "byteSha256": self.byte_sha256,
                        "stateRoot": result.state_root,
                        "planRoot": result.plan_root,
                        "resultRoot": result.result_root,
                    },
                )
            )
        return docs
