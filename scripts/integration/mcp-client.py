import asyncio,json,sys,shutil
from pathlib import Path
from mcp import ClientSession,StdioServerParameters
from mcp.client.stdio import stdio_client
async def run():
 config=json.loads(Path(sys.argv[1]).read_text())
 params=StdioServerParameters(**next(iter(config['mcpServers'].values())))
 print('Testing',shutil.which(params.command))
 async with stdio_client(params) as (rx,tx):
  async with ClientSession(rx,tx) as session:
   hello=await session.initialize()
   print(hello.serverInfo,hello.protocolVersion)
   tools=await session.list_tools()
   assert [t.name for t in tools.tools]==['count_words','count_bytes']
   await session.send_ping()
   for key,expected in [('count_words','2'),('count_bytes','8')]:
    r=await session.call_tool(key,arguments={'input':'hi! 🌎'})
    assert r.content[0].text==expected and not r.isError,r
    print(key,r.content[0].text)
   r=await session.call_tool('count_words',arguments={'input':False})
   assert r.isError
   print('PASS MCP SDK listing, ping, calls and invalid input')
asyncio.run(asyncio.wait_for(run(),20))
