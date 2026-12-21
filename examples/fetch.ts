type Collection = { name: string; items: number }

const response = await fetch('https://nichedb.dev/api/v1/collections')
if (!response.ok) throw new Error(`NicheDB answered ${response.status}`)
const { collections }: { collections: Collection[] } = await response.json()

const largest = collections.sort((a, b) => b.items - a.items).slice(0, 5)
for (const { name, items } of largest) {
  console.log(name.padEnd(20), items.toLocaleString('en-US'))
}
