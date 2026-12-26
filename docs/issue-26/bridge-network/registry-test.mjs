// Requires the #34 build helper. No Cloudflare calls or operator commands.
import {registry,digest} from '../../../backend/stand/cloud/build.mjs'
import {bundle} from './build.mjs'
import {randomUUID,randomBytes} from 'node:crypto'
import assert from 'node:assert/strict'
const fake={account:randomBytes(16).toString('hex'),run:randomUUID(),database:randomUUID(),
  subdomain:'synthetic',started:Date.now(),sha:randomBytes(20).toString('hex')}
const raw=JSON.stringify(fake),approval=digest(raw) // Only the synthetic test self-signals approval.
const source=await bundle(raw,approval)
const {origin}=registry(raw,approval)
assert.ok(source.includes(origin))
for(const field of [fake.account,fake.database,fake.sha,'https://ph31.invalid','operatorHash'])
  assert.ok(!source.includes(field))
await assert.rejects(bundle(JSON.stringify({...fake,subdomain:'other'}),approval))
const expired=JSON.stringify({...fake,started:fake.started-1800001})
await assert.rejects(bundle(expired,digest(expired)))
console.log('PASS #34 registry pin, metadata exclusion, changed registry and deadline')
