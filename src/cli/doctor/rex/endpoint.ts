export function rexBlockEndpoint(env: NodeJS.ProcessEnv, platform: NodeJS.Platform) {
  const block = env.REX_BLOCK;
  const address = env.REX_SERVER;
  if (!block || !/^block:[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/iu.test(block) || !address)
    return;
  // A surrounding Rex block can outlive the terminal selected inside a multiplexer.
  if (env.TMUX || env.STY) return;

  if (platform === "win32") {
    const pipe =
      address.match(/^npipe:\/\/\/\/\.\/pipe\/([\w.-]+)$/iu) ??
      address.match(/^\\\\\.\\pipe\\([\w.-]+)$/iu);
    if (pipe) return { block, path: "\\\\.\\pipe\\" + pipe[1] };
    return;
  }
  if (address.startsWith("/")) return { block, path: address };
  if (!address.startsWith("unix:///")) return;
  try {
    const url = new URL(address);
    if (!url.host && !url.search && !url.hash)
      return { block, path: decodeURIComponent(url.pathname) };
  } catch {
    return;
  }
}
