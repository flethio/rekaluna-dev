// The upstream editor's optional analytics, email list, and public usage
// counter are intentionally disabled in Rekaluna. Document content, embedded
// image bytes, and actions stay on this device unless the user exports a file.

export type StatEvent = 'design_created' | 'template_opened' | 'export' | 'generate_used' | 'chatgpt_used' | 'photo_placed' | 'mcp_opened';
export type SubscribeResult = 'ok' | 'invalid' | 'limited' | 'failed';
export type Usage = { installs30d: number; designs: number; exports: number };

export function sharingOn() {
  return false;
}

export function setSharing(_on: boolean) {
  // Analytics sharing is not part of the Rekaluna editor build.
}

export function track(_name: StatEvent) {
  // Deliberately no-op: no telemetry endpoint is contacted.
}

export function pingOncePerDay() {
  // Deliberately no-op: no telemetry endpoint is contacted.
}

export async function subscribe(_email: string, _source: 'footer' | 'export'): Promise<SubscribeResult> {
  return 'failed';
}

export const isSubscribed = () => false;
export const exportNoteSeen = () => true;
export const markExportNoteSeen = () => {};
export function useUsage(): Usage | null {
  return null;
}
export const SHOW_USAGE_FROM = Number.POSITIVE_INFINITY;
