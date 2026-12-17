// Only uses disposable accounts and a synthetic directory installed by the fixture.
export async function operationsActions({ author, guest, owner, check }) {
  const settings = '/api/admin/settings'
  const invites = '/api/admin/invitations'
  const delivery = '/api/admin/delivery'
  const directory = '/api/admin/curate'
  const initial = await owner(settings)
  check(!initial.analytics && !initial.registration && !initial.inviteOnly, 'SETTINGS_BASE')
  const issue = {action:'issue',capacity:1,days:1}
  await owner(invites,issue,409)
  await author(invites,issue,403)
  await owner(settings,{...initial,registration:true,inviteOnly:true,previousMode:'closed'})
  try {
    const result=await owner(invites,issue)
    const { code, id } = result.issued
    check(result.seats===1 && code && id, 'ISSUE')
    const view=await guest('/api/publication')
    check(view.inviteOnly && !JSON.stringify(view).includes(code), 'INVITATION_VIEW')
    const revoke={action:'revoke',id}
    await owner(invites,revoke)
    check((await owner(invites)).seats===0,'EMPTY_INVITES')
    await owner(invites,revoke,409)
  } finally {
    const after=await owner(settings,{...initial,previousMode:'invite'})
    check(!after.inviteOnly && !after.registration, 'INVITATION_CLOSED')
  }

  const { mail,policy }=await owner(delivery)
  check(policy.demo===true && mail.demo===true && !mail.enabled && !mail.configured &&
    !mail.host && !mail.login && !mail.from && !policy.requireVerified,'DELIVERY_DEMO')
  const {operator,contact,requireVerified}=policy
  const policyChange = {action:'policy',operator:'临时联调站',contact:'pilot@example.invalid',requireVerified:true}
  await author(delivery,policyChange,403)
  try {
    await owner(delivery,policyChange)
    check((await guest('/api/policy')).requireVerified===true, 'POLICY_ON')
  } finally {
    await owner(delivery,{action:'policy',operator,contact,requireVerified})
  }
  // Reapply the disabled default. No SMTP endpoint, address or password is configured.
  const update = {action:'smtp',enabled:false,port:mail.port,host:'',login:'',from:'',password:''}
  const result=await owner(delivery,update)
  check(!result.mail.configured && !result.mail.enabled && !result.policy.requireVerified,'SMTP_DISABLED')
  const simulated=await owner(delivery,{action:'test'})
  check(typeof simulated.demoCode==='string' && simulated.demoCode.length>0, 'SIMULATION')

  const sync={action:'sync',id:'shadcn'}
  await author(directory,sync,403)
  const first=await owner(directory,sync)
  const again=await owner(directory,sync)
  check(first.added===1 && !first.duplicates && again.added===0 && again.duplicates===1, 'DIRECTORY')
}
