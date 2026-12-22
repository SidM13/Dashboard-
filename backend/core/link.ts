export function parseLink(url: string): { spreadsheetId: string; tabId: number | null } | null {
  const id = /^https:\/\/docs\.google\.com\/spreadsheets\/(?:u\/\d+\/)?d\/([\w-]{10,})/.exec(url.trim())?.[1];
  const gid = /[#?&]gid=(\d+)/.exec(url)?.[1];
  return id ? { spreadsheetId: id, tabId: gid ? Number(gid) : null } : null;
}
