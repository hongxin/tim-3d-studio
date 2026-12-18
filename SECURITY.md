# Security policy

## Supported versions

Security fixes are provided for the latest released `0.1.x` line. Tim 3D Studio
targets DeepSeek Harness `>=0.2.2-rc.5 <0.3.0`.

## Reporting a vulnerability

Please do not open a public issue for a vulnerability. Use the repository's
**Security → Report a vulnerability** GitHub Security Advisory flow, or email
**Hongxin Zhang** at <hongxin.zhang@gmail.com>. Include the affected version,
reproduction steps and the impact you believe is possible. We will acknowledge
the report and coordinate a fix and disclosure.

## Scope and security model

Tim 3D Studio is a local DSH plugin. It does not run a network service of its
own and makes no external network requests at runtime.

- The plugin executes with the permissions of the DSH process. Tools can write
  exports to caller-supplied local paths and maintain session documents under
  the configured state directory. Tool approvals and the DSH sandbox are the
  primary execution boundary.
- Solid programs are evaluated by the Sculta WASM engine, and NURBS/subdivision
  operations run in local TypeScript. These are modeling inputs, not an
  arbitrary-code execution interface, but malformed inputs can still consume
  CPU or memory.
- The browser Studio talks only to same-origin `/tim3d/*` routes. Those routes
  require the custom `x-tim3d-client` header and check the request origin; no
  CORS preflight is answered.
- The MCP bridge communicates with its parent over stdin/stdout. Stdio ownership
  is its access boundary; it does not open a listening socket.
- Session documents and exports are local files. Protect the state directory and
  any paths you pass to export tools like other local working data.

Reports about vulnerabilities in Sculta's engine, DeepSeek Harness, OpenNURBS or
other dependencies are best sent to those projects as well; we will coordinate
where relevant.
