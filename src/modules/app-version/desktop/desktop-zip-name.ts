import { parseClientBuild } from '../../../common/client-info/client-info';

/** vknex-desktop-<version>-b<N>-win-x64.zip, as NexERP scripts/release-windows.sh names it. */
const DESKTOP_ZIP = /^vknex-desktop-[A-Za-z0-9._-]+-b([1-9]\d*)-win-x64\.zip$/;
/** Our own unfinished download of such a zip: <zip>.<pid>.part */
const DESKTOP_PART = /^(vknex-desktop-.+)\.\d+\.part$/;

/** The build in a desktop zip's file name; null = not one of ours. */
export function desktopZipBuild(fileName: string): number | null {
  const match = DESKTOP_ZIP.exec(fileName);
  return match ? parseClientBuild(match[1]) : null;
}

export function isDesktopPart(fileName: string): boolean {
  const match = DESKTOP_PART.exec(fileName);
  return match !== null && desktopZipBuild(match[1]) !== null;
}
