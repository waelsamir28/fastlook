type Crumb = { name: string; path: string };

/** Keep the drive or UNC share as one navigable root. Build each prefix once. */
export function crumbsOf(p: string): Crumb[] {
  const parts = p.split(/[\\/]+/).filter(Boolean);
  const crumbs: Crumb[] = [];
  const sep = p.startsWith("/") && !p.startsWith("//") ? "/" : "\\";
  let prefix = "";
  if (/^[\\/]{2}/.test(p) && parts.length >= 2) {
    prefix = `\\\\${parts.shift()}\\${parts.shift()}\\`;
  } else if (/^[A-Za-z]:$/.test(parts[0])) {
    prefix = `${parts.shift()}\\`;
  } else if (p.startsWith("/")) {
    prefix = "/";
  }
  if (prefix) crumbs.push({ name: prefix === "/" ? prefix : prefix.slice(0, -1), path: prefix });
  for (const name of parts) {
    prefix += (prefix && !prefix.endsWith(sep) ? sep : "") + name;
    crumbs.push({ name, path: prefix });
  }
  return crumbs;
}

export function parentOf(p: string): string {
  const crumbs = crumbsOf(p);
  return crumbs[crumbs.length - 2]?.path ?? "";
}
