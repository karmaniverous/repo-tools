/**
 * Test helper: a private npm registry with one package on it, run in a
 * process of its own because the pack check's npm calls block this one.
 * Spawns Node; stopped after each test.
 *
 * @module
 */
import { type ChildProcess, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';

import { afterEach } from 'vitest';

/** The token the registry wants. */
export const registryToken = 'fixture-token';

/** Serves the tarball in argv[1] as version 1.0.0 of the package in argv[2]; 401 without the token in argv[3]. Prints its port. */
const server = `
const { readFileSync } = require('node:fs');
const { createHash } = require('node:crypto');
const [, tarball, name, token] = process.argv;
const body = readFileSync(tarball);
const integrity = 'sha512-' + createHash('sha512').update(body).digest('base64');
const server = require('node:http').createServer((req, res) => {
  if (req.headers.authorization !== 'Bearer ' + token) return res.writeHead(401).end('{}');
  if (req.url.endsWith('.tgz')) return res.end(body);
  const base = req.url.split('/')[1];
  const dist = { tarball: 'http://' + req.headers.host + '/' + base + '/package.tgz', integrity };
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ name, 'dist-tags': { latest: '1.0.0' }, versions: { '1.0.0': { name, version: '1.0.0', dist } } }));
});
server.listen(0, '127.0.0.1', () => console.log(server.address().port));
`;

/**
 * Register cleanup for the calling test file and return a function that
 * starts a registry.
 *
 * @returns A function that serves a tarball as a package's only version and resolves to the registry's address, without `http://`: a host, a port and a path of its own.
 */
export const usePrivateRegistry = (): ((
  tarball: string,
  name: string,
) => Promise<string>) => {
  const running: ChildProcess[] = [];
  afterEach(() => {
    for (const child of running.splice(0)) child.kill();
  });
  return async (tarball, name) => {
    const child = spawn(
      process.execPath,
      ['-e', server, tarball, name, registryToken],
      { stdio: ['ignore', 'pipe', 'inherit'] },
    );
    running.push(child);
    const [port] = (await once(child.stdout, 'data')) as [Buffer];
    // npm caches what a registry says by its URL, and the pack check prefers
    // the cache, so a port used before would answer without the token.
    return `127.0.0.1:${port.toString().trim()}/${randomUUID()}`;
  };
};
