// One request-local role snapshot supplies only the existing public account fields.
export function accountUser(account, roles, {includeUserRole=false}={}) {
  const record=roles.effective(account.id)
  const staff=!!record?.staff
  const role=staff?(record.base==='owner'?'owner':'editor'):(record?.base||'user')
  return {id:account.id,name:account.name,...((includeUserRole||role!=='user')&&{role}),
    roles:record?.roles||[],permissions:record?.permissions||[],staff}
}
