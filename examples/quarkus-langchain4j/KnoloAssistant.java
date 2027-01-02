package ai.knolo.examples.quarkus;

import dev.langchain4j.service.SystemMessage;
import dev.langchain4j.service.UserMessage;
import io.quarkiverse.langchain4j.RegisterAiService;
import io.quarkiverse.langchain4j.mcp.runtime.McpToolBox;

@RegisterAiService
public interface KnoloAssistant {

    @SystemMessage(
        "Use knolo_search to retrieve passages from the pinned Knowledge Image, "
            + "then call knolo_get with the returned imageId, objectId, and stateRoot before quoting. "
            + "Include receiptId and stateRoot in tool output. "
            + "A receipt is an integrity check; it does not mean a claim is proven."
    )
    @McpToolBox("knolo")
    String answer(@UserMessage String question);
}
