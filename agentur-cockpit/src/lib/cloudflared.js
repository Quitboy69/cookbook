// Das Werkzeug cloudflared (Apache-2.0) kommt aus der offiziellen Veroeffentlichung von Cloudflare.
// Die Pruefsummen stehen hier fest; berechnet und verglichen in .github/workflows/agentur-cockpit-pruefsummen.yml.
export const TOOL_VERSION = '2026.12.2';
export const RELEASE = `https://github.com/cloudflare/cloudflared/releases/download/${TOOL_VERSION}/`;
/** Pruefsumme jeweils vom Programm selbst (bei .tgz also vom Inhalt), wie in den Versionshinweisen von Cloudflare. */
export const TOOL_FILES = {
  'darwin-arm64': { file: 'cloudflared-darwin-arm64.tgz', size: 20_120_113, sha256: 'fc141a98e7ea45a691b9c5b72fde614b1e5f17bf4ae3e499084a8da6d6595082' },
  'darwin-x64': { file: 'cloudflared-darwin-amd64.tgz', size: 22_082_726, sha256: '9baf2bba0c2d8e7cf4e78e7a452cd69a045d4c02d4b46e2267d2bb8e5230bbe7' },
  'win32-x64': { file: 'cloudflared-windows-amd64.exe', size: 56_006_800, sha256: '6957105acaf646bd45a85f651057bde93738a7124dc41d6324f8abfe530a7264' },
  'linux-x64': { file: 'cloudflared-linux-amd64', size: 40_733_367, sha256: '758796d8fdea3c095a6899865e50a7a80b99d12d63a6e0e881ac14dcb1da51c2' },
  'linux-arm64': { file: 'cloudflared-linux-arm64', size: 38_129_246, sha256: '4dcab96c353485a9b7f3919c2762f2875560553469460c821a696b6f16e2d947' },
};
