// Sends requests the sponsor must refuse to the live app, and checks that it does.
// Usage: node scripts/verify-sponsor.mjs [app-url]
const APP = (process.argv[2] ?? 'https://pullcord-bay.vercel.app').replace(/\/$/, '');
const VAULT = `C${'A'.repeat(55)}`;

const cases = [
  ['Create a vault without proof of work', '/api/vault/create', {}],
  ['Mint test tokens without proof of work', '/api/faucet/mint', {}],
  ['Start a demo without proof of work', '/api/demo/provision', {}],
  ['Relay a call with no session token', '/api/relay/submit', { contractId: VAULT, fn: 'pull_cord', args: [] }],
  ['Relay a call with a forged session token', '/api/relay/submit', {
    sessionToken: `${Buffer.from('{}').toString('base64url')}.${'A'.repeat(43)}`,
    contractId: VAULT,
    fn: 'pull_cord',
    args: [],
  }],
  ['Recover a vault without its rescue key', '/api/vault/recover', { vaultId: VAULT }],
  ['Forge a chain alert without the webhook secret', '/api/alerts/chain', {}],
  ['Forge a Telegram message without the bot secret', '/api/alerts/telegram', {}],
];

let failed = 0;
for (const [name, path, body] of cases) {
  const res = await fetch(`${APP}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  // A refusal is a 4xx. Success, a server error or a missing route does not count.
  const refused = res.status >= 400 && res.status < 500 && ![404, 405].includes(res.status);
  if (!refused) failed += 1;
  console.log(`${refused ? 'REFUSED' : 'PROBLEM'}  ${res.status}  ${name}  ${text.slice(0, 90)}`);
}
console.log(`\n${cases.length - failed}/${cases.length} refused`);
process.exit(failed ? 1 : 0);
