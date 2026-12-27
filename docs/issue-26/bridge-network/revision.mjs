// Operator-side metadata only. Values from the runtime are never requested.
import {slot} from './pair.mjs'
export function applied(expected,metadata,deployment){
  const r=expected.revision
  if(!Number.isSafeInteger(r)||r<=expected.previous||!Number.isSafeInteger(expected.previous)||
    typeof expected.present!=='boolean'||!expected.project||!expected.version||!expected.deployment||
    metadata?.project_id!==expected.project||metadata.revision!==r||!Array.isArray(metadata.entries)||
    deployment?.project_id!==expected.project||deployment.id!==expected.deployment||
    deployment.version_id!==expected.version||deployment.type!=='publish'||
    deployment.status!=='succeeded'||deployment.publication_stage!=='ready'||
    deployment.env_set_revision!==r)return false
  const entries=metadata.entries.filter(e=>e?.key===slot)
  return expected.present?entries.length===1&&entries[0].is_secret===true&&entries[0].value==null:entries.length===0
}
