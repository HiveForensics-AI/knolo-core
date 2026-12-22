"""Run explicitly with a configured Strands model provider; calls may incur charges."""
from strands import Agent
from server import knolo_client

client = knolo_client()
client.start()
try:
    agent = Agent(tools=[client])
    print(agent("Search the pinned policy for enterprise refunds. Cite the retrieved passage."))
finally:
    client.stop(None, None, None)
