// Sites supplies verified identity headers. Anonymous visitors can only read.
export function canManage(req: Request, env: Record<string, any>) {
  if (!req.headers.get('oai-authenticated-user-id')) return false;
  const email = req.headers.get('oai-authenticated-user-email')?.trim().toLowerCase();
  const admins = String(env.ADMIN_EMAILS || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
  return !!email && admins.includes(email);
}

export function visitorSnapshot(data: any, manage: boolean) {
  const {chatId, ...publicSettings} = data.settings;
  return {...data, settings: publicSettings, access: {canManage: manage}};
}
